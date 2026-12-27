
import os
import re
import time
import uuid
import logging
import tempfile
import subprocess
import threading
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

ROOT = Path(os.getenv("AUTO_AVSR_ROOT", "/content/auto_avsr_inference"))
DEVICE = os.getenv("DEVICE", "cuda:0")
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "500"))
UPLOAD_DIR = Path("/content/vocavision_uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MODALITY_LABELS = {
    "audio": "Audio-only recognition",
    "video": "Video-only recognition",
    "audiovisual": "Audio-visual recognition",
}

MODALITY_ORDER = ["audio", "video", "audiovisual"]

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger("VocaVision")

app = FastAPI(title="VocaVision API", version="1.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------
# MODEL PIPELINES
# --------------------------------------------------

pipelines = {}
pipeline_error = None


def initialize_pipelines():
    global pipelines, pipeline_error

    try:
        import sys

        os.chdir(str(ROOT))

        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))

        from pipelines.pipeline import InferencePipeline

        configs = {
            "audio": ("configs/LRS3_A_WER1.0.ini", False),
            "video": ("configs/LRS3_V_WER19.1_no_lm.ini", True),
            "audiovisual": ("configs/LRS3_AV_WER0.9.ini", True),
        }

        loaded = {}

        for key, (config, face_track) in configs.items():
            logger.info("Loading %s model...", key)

            loaded[key] = InferencePipeline(
                config,
                detector="retinaface",
                face_track=face_track,
                device=DEVICE
            )

            logger.info("%s model loaded successfully.", key)

        pipelines = loaded
        pipeline_error = None
        logger.info("All three VocaVision models are ready.")

    except Exception as exc:
        pipeline_error = f"{type(exc).__name__}: {exc}"
        pipelines = {}
        logger.exception("Model initialization failed.")


# --------------------------------------------------
# JOB STORAGE
# --------------------------------------------------

jobs = {}
processing_lock = threading.Lock()


def update_job(job_id, **updates):
    if job_id in jobs:
        jobs[job_id].update(updates)


def make_job_stages(selected_modalities):
    return (
        ["Upload received", "Preparing video"]
        + [MODALITY_LABELS[key] for key in selected_modalities]
        + ["Comparing results"]
    )


def update_stage(job_id, stage_index, stages):
    stage_count = len(stages)

    # Align the progress endpoint with the centre of each stage marker.
    progress = round(((stage_index + 0.5) / stage_count) * 100)
    progress = min(progress, 99)

    update_job(
        job_id,
        stage=stages[stage_index],
        stage_index=stage_index,
        stage_count=stage_count,
        stages=stages,
        progress=progress
    )


# --------------------------------------------------
# TEXT EVALUATION
# --------------------------------------------------

def normalize(text):
    return re.sub(
        r"\s+",
        " ",
        re.sub(r"[^\w\s']", "", text.lower())
    ).strip()


def edit_distance(a, b):
    previous = list(range(len(b) + 1))

    for i, x in enumerate(a, 1):
        current = [i]

        for j, y in enumerate(b, 1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[j] + 1,
                    previous[j - 1] + (x != y)
                )
            )

        previous = current

    return previous[-1]


def evaluate(reference, prediction):
    if not reference.strip():
        return {
            "wer_pct": None,
            "cer_pct": None,
            "word_accuracy_pct": None
        }

    ref = normalize(reference)
    pred = normalize(prediction)

    ref_words = ref.split()
    pred_words = pred.split()

    word_errors = edit_distance(ref_words, pred_words)
    char_errors = edit_distance(list(ref), list(pred))

    wer = word_errors / max(len(ref_words), 1) * 100
    cer = char_errors / max(len(ref), 1) * 100

    return {
        "wer_pct": round(wer, 2),
        "cer_pct": round(cer, 2),
        "word_accuracy_pct": round(100 - wer, 2)
    }


# --------------------------------------------------
# TRANSCRIPT MERGING
# --------------------------------------------------

def merge_predictions(predictions, max_overlap=12):
    merged = []

    for prediction in predictions:
        words = str(prediction).strip().split()

        if not words:
            continue

        overlap = 0
        limit = min(max_overlap, len(merged), len(words))

        for size in range(limit, 0, -1):
            if (
                [w.lower() for w in merged[-size:]]
                == [w.lower() for w in words[:size]]
            ):
                overlap = size
                break

        merged.extend(words[overlap:])

    return " ".join(merged)


# --------------------------------------------------
# VIDEO PROCESSING
# --------------------------------------------------

def video_duration(path):
    command = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(path)
    ]

    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        check=True
    )

    return float(result.stdout.strip())


def make_chunks(source, output_dir, chunk_seconds=15, stride_seconds=14):
    duration = video_duration(source)
    output_dir.mkdir(parents=True, exist_ok=True)

    chunks = []
    start = 0.0
    index = 1

    while start < duration:
        length = min(chunk_seconds, duration - start)
        target = output_dir / f"chunk_{index:03d}.mp4"

        command = [
            "ffmpeg",
            "-y",
            "-loglevel", "error",
            "-ss", str(start),
            "-i", str(source),
            "-t", str(length),
            "-map", "0:v:0",
            "-map", "0:a:0?",
            "-c:v", "libx264",
            "-preset", "ultrafast",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "128k",
            "-threads", "2",
            "-movflags", "+faststart",
            str(target)
        ]

        subprocess.run(
            command,
            check=True,
            capture_output=True
        )

        chunks.append(target)

        if start + length >= duration:
            break

        start += stride_seconds
        index += 1

    return chunks, duration


def run_one_modality(key, chunks):
    predictions = []
    pipeline = pipelines[key]

    for chunk in chunks:
        prediction = pipeline(str(chunk))
        predictions.append(prediction)

    return merge_predictions(predictions)


# --------------------------------------------------
# BACKGROUND JOB
# --------------------------------------------------

def process_video_job(
    job_id,
    source,
    filename,
    reference_text,
    selected_modalities
):
    total_start = time.time()
    stages = make_job_stages(selected_modalities)

    try:
        with processing_lock:
            update_stage(job_id, 1, stages)

            logger.info("Job %s: preparing %s", job_id, filename)

            with tempfile.TemporaryDirectory(prefix="vocavision_") as temp:
                temp_path = Path(temp)

                try:
                    chunks, duration = make_chunks(
                        source,
                        temp_path / "chunks"
                    )
                except Exception as exc:
                    raise RuntimeError(f"Could not prepare video: {exc}")

                logger.info(
                    "Job %s: video prepared | Duration: %.2f sec | Chunks: %d",
                    job_id,
                    duration,
                    len(chunks)
                )

                results = {}

                for modality_index, key in enumerate(selected_modalities, start=2):
                    update_stage(job_id, modality_index, stages)

                    start = time.time()
                    logger.info(
                        "Job %s: %s inference started.",
                        job_id,
                        key
                    )

                    transcript = run_one_modality(key, chunks)
                    processing_time = round(time.time() - start, 2)

                    results[key] = {
                        "transcript": transcript,
                        "processing_seconds": processing_time,
                        "metrics": evaluate(reference_text, transcript)
                    }

                    logger.info(
                        "Job %s: %s completed in %.2f sec.",
                        job_id,
                        key,
                        processing_time
                    )

                comparison_index = len(stages) - 1
                update_stage(job_id, comparison_index, stages)

                total_time = round(time.time() - total_start, 2)

                result = {
                    "filename": filename,
                    "video_duration_seconds": duration,
                    "total_processing_seconds": total_time,
                    "reference_provided": bool(reference_text.strip()),
                    "selected_modalities": selected_modalities,
                    "results": results
                }

                update_job(
                    job_id,
                    status="completed",
                    stage="Completed",
                    stage_index=len(stages) - 1,
                    stage_count=len(stages),
                    stages=stages,
                    progress=100,
                    result=result
                )

                logger.info(
                    "Job %s completed successfully in %.2f sec.",
                    job_id,
                    total_time
                )

    except Exception as exc:
        logger.exception("Job %s failed.", job_id)

        update_job(
            job_id,
            status="failed",
            stage="Failed",
            error=f"{type(exc).__name__}: {exc}"
        )

    finally:
        try:
            source.unlink(missing_ok=True)
        except Exception:
            logger.warning("Could not remove uploaded file: %s", source)


# --------------------------------------------------
# API ENDPOINTS
# --------------------------------------------------

@app.get("/")
def home():
    return {"message": "VocaVision API is running"}


@app.get("/api/health")
def health():
    return {
        "status": "ready" if len(pipelines) == 3 else "not_ready",
        "loaded_modalities": list(pipelines.keys()),
        "pipeline_error": pipeline_error
    }


@app.post("/api/process")
async def process_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    reference_text: str = Form(""),
    selected_modalities: str = Form("audio,video,audiovisual")
):
    logger.info("Received video processing request.")

    if len(pipelines) != 3:
        raise HTTPException(
            status_code=503,
            detail=f"Models are not ready. {pipeline_error or 'Check the Colab setup.'}"
        )

    if (
        not file.filename
        or Path(file.filename).suffix.lower()
        not in {".mp4", ".mov", ".mkv", ".webm", ".avi"}
    ):
        raise HTTPException(
            status_code=400,
            detail="Upload a supported video file."
        )

    selected = [
        key for key in MODALITY_ORDER
        if key in {
            item.strip().lower()
            for item in selected_modalities.split(",")
            if item.strip()
        }
    ]

    if not selected:
        raise HTTPException(
            status_code=400,
            detail="Select at least one recognition modality."
        )

    job_id = str(uuid.uuid4())
    safe_filename = Path(file.filename).name
    source = UPLOAD_DIR / f"{job_id}_{safe_filename}"

    size = 0

    try:
        with source.open("wb") as output:
            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                size += len(chunk)

                if size > MAX_UPLOAD_MB * 1024 * 1024:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Maximum upload size is {MAX_UPLOAD_MB} MB."
                    )

                output.write(chunk)

    except Exception:
        source.unlink(missing_ok=True)
        raise

    finally:
        await file.close()

    if size == 0:
        source.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail="The uploaded video is empty."
        )

    stages = make_job_stages(selected)

    logger.info(
        "Job %s created | File: %s | Size: %.2f MB | Modalities: %s",
        job_id,
        safe_filename,
        size / (1024 * 1024),
        ", ".join(selected)
    )

    jobs[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "stage": stages[0],
        "stage_index": 0,
        "stage_count": len(stages),
        "stages": stages,
        "progress": round(0.5 / len(stages) * 100),
        "selected_modalities": selected,
        "result": None,
        "error": None
    }

    background_tasks.add_task(
        process_video_job,
        job_id,
        source,
        safe_filename,
        reference_text,
        selected
    )

    return {
        "job_id": job_id,
        "status": "queued",
        "selected_modalities": selected,
        "stages": stages
    }


@app.get("/api/status/{job_id}")
def get_job_status(job_id: str):
    job = jobs.get(job_id)

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Processing job not found. It may have expired after a backend restart."
        )

    return job


# --------------------------------------------------
# STARTUP
# --------------------------------------------------

@app.on_event("startup")
def startup_load_models():
    initialize_pipelines()
