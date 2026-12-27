# VocaVision
<<<<<<< HEAD

### See Every Word. Hear Beyond Sound.

**VocaVision** is an AI-powered audio-visual speech recognition application designed to make spoken communication more accessible, particularly for deaf and hard-of-hearing individuals.

It combines audio signals and visual lip movements to recognise speech and generate captions. By leveraging pretrained Auto-AVSR models, the application provides three recognition modes: audio-only, video-only, and audio-visual recognition.

---

## Overview

Traditional speech recognition systems primarily depend on audio input. However, background noise, unclear speech, and poor audio quality can affect recognition accuracy.

VocaVision addresses this limitation by incorporating visual information from lip movements alongside audio signals.

Users can upload a video, select the recognition modes they want to evaluate, and view the generated transcripts in a unified interface.

## Key Features

- **Audio-only Recognition:** Recognises spoken words using audio input.
- **Video-only Recognition:** Recognises speech using visual information from lip movements.
- **Audio-visual Recognition:** Combines audio and visual information for speech recognition.
- **Multiple Recognition Modes:** Select one, two, or all three recognition modes.
- **Video Upload and Preview:** Upload and preview supported video files.
- **Background Processing:** Processes videos asynchronously to avoid long-running HTTP requests.
- **Live Processing Status:** Displays processing stages and progress.
- **Transcript Comparison:** View the outputs of the selected recognition modes.
- **Copy Transcript:** Copy generated transcripts directly.
- **Download Transcript:** Save recognised transcripts as text files.
- **Reference-based Evaluation:** Provide a reference transcript to calculate WER, CER, and word accuracy.
- **Cloud GPU Inference:** Run computationally intensive recognition models using Google Colab GPU resources.

## Recognition Modes

| Mode | Input | Purpose |
|---|---|---|
| Audio-only | Audio | Recognises speech from audio signals |
| Video-only | Video | Recognises speech from lip movements |
| Audio-visual | Audio + Video | Combines both modalities |

## Technology Stack

### Frontend
- React.js
- Vite
- JavaScript
- CSS
- Lucide React

### Backend
- Python
- FastAPI
- Uvicorn

### AI / Machine Learning
- Auto-AVSR
- PyTorch
- Convolutional Neural Networks
- ResNet-18
- Conformer
- Transformer Decoder
- Connectionist Temporal Classification (CTC)

### Development and Deployment
- Google Colab
- NVIDIA CUDA
- Cloudflare Tunnel
- Git and GitHub

## System Architecture

```text
                 USER
                   |
                   v
          React + Vite Frontend
                   |
                   v
             Video Upload
                   |
                   v
          FastAPI Backend
                   |
                   v
          Background Job Queue
                   |
          Video Preprocessing
                   |
          +--------+--------+
          |        |        |
          v        v        v
        Audio    Video   Audio-Visual
        Model    Model      Model
          |        |        |
          v        v        v
       Audio    Visual   Combined
       Output   Output    Output
          |        |        |
          +--------+--------+
                   |
                   v
          Transcript Comparison
                   |
                   v
          Evaluation Metrics
                   |
                   v
             React Frontend
                   |
                   v
           Generated Captions
```

## How It Works

1. **Upload:** The user uploads a video through the React interface.
2. **Select:** The user chooses one or more recognition modes.
3. **Preprocess:** The backend prepares the audio and video inputs required by the selected models.
4. **Recognise:** The selected pretrained Auto-AVSR pipelines process the inputs.
5. **Compare:** The generated transcripts are returned to the frontend.
6. **Evaluate:** If a reference transcript is provided, the application calculates recognition metrics.
7. **Display:** The user can view, copy, and download the generated transcripts.

## Evaluation Metrics

VocaVision supports reference-based evaluation using the following metrics:

| Metric | Description |
|---|---|
| Word Error Rate (WER) | Measures word-level recognition errors |
| Character Error Rate (CER) | Measures character-level recognition errors |
| Word Accuracy | Measures word-level recognition accuracy based on the evaluation implementation |

A reference transcript is optional. Without one, the application displays the generated transcripts without reference-based evaluation scores.

## Project Structure

```text
VocaVision/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── style.css
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── .env
│
├── backend/
│   ├── main.py
│   └── requirements.txt
│
├── README.md
└── .gitignore
```

*The structure above illustrates the logical organisation. Adapt the folder names to match the actual repository.*

## Installation and Setup

### Prerequisites

- Python 3.10 or compatible version supported by the inference dependencies
- Node.js and npm
- Git
- Google account with access to Google Colab
- GPU runtime recommended for model inference

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd VocaVision
```

### 2. Frontend Setup

Navigate to the frontend directory:

```bash
cd frontend
npm install
```

Create a `.env` file:

```env
VITE_API_BASE_URL=http://localhost:8000
```

Start the development server:

```bash
npm run dev
```

The frontend will generally be available at:

```text
http://localhost:5173
```

### 3. Backend Setup

Navigate to the backend directory:

```bash
cd backend
pip install -r requirements.txt
```

Start the FastAPI server:

```bash
uvicorn main:app --host 0.0.0.0 --port 8000
```

The backend API will be available at:

```text
http://localhost:8000
```

### 4. AI Model Setup

VocaVision uses pretrained Auto-AVSR inference models.

The model repository, inference dependencies, configuration files, and pretrained checkpoints must be available in the inference environment.

For GPU-based inference, Google Colab can be used.

The backend must be configured with the correct model paths, checkpoint files, device, and inference dependencies before starting the application.

**Note:** The pretrained model checkpoints are not included in this GitHub repository. They must be obtained separately and configured in the inference environment.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Checks backend and model readiness |
| POST | `/api/process` | Uploads a video and starts a background processing job |
| GET | `/api/status/{job_id}` | Retrieves the status and result of a processing job |

### Processing Workflow

The `/api/process` endpoint accepts:
- Video file
- Optional reference transcript
- Selected recognition modalities

It returns a job identifier.

The frontend periodically queries `/api/status/{job_id}` to retrieve processing progress and the final recognition results.

## Current Development Status

VocaVision is under active development.

**Implemented**
- Three pretrained recognition pipelines.
- Audio-only, video-only, and audio-visual inference.
- Video upload and preview.
- Selectable recognition modes.
- Background processing and job-status tracking.
- Transcript display, copying, and downloading.
- Reference-based evaluation.

**Planned Enhancements**
- Word-level and phrase-level timestamp alignment.
- Playback-synchronised captions.
- Improved caption timing and visual presentation.
- Further optimisation of inference time.
- Additional evaluation and performance analysis.

## Accessibility Goals

VocaVision aims to support more inclusive communication by making spoken content easier to understand.

Potential application areas include:

- Meetings and group discussions.
- Educational videos and lectures.
- AI-powered interview environments.
- Video content accessibility.
- Situations where audio alone may not provide sufficient speech information.

## Future Scope

- Real-time audio-visual speech recognition.
- Word-level synchronised captions.
- Speaker identification and speaker-aware captions.
- Improved performance in noisy environments.
- Multilingual speech recognition.
- Integration with live communication platforms.

## Acknowledgements

VocaVision builds upon the research and pretrained models provided by the Auto-AVSR project.

Special acknowledgement to the researchers and open-source contributors whose work makes audio-visual speech recognition more accessible to developers.

## Disclaimer

VocaVision is an academic project developed for learning, experimentation, and accessibility research. Recognition performance may vary depending on video quality, lighting, speaker visibility, audio clarity, and other environmental conditions.

---

**VocaVision — Every voice deserves to be understood.**
=======
AI-powered audio-visual speech recognition for accessible communication.
>>>>>>> 5d6823c07d54792c6452226ce38167d246e5776d
