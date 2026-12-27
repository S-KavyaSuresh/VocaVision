
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines, Captions, Check, ChevronRight, CircleAlert,
  CloudUpload, Copy, Download, Eye, FileVideo, LoaderCircle,
  Play, ScanFace, Waves, X
} from 'lucide-react'
import './style.css'

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

const modalityOptions = [
  { key: 'audio', title: 'Audio-only', description: 'Recognition using audio' },
  { key: 'video', title: 'Video-only', description: 'Recognition using lip movements' },
  { key: 'audiovisual', title: 'Audio-visual', description: 'Recognition using both' }
]

const modalityCards = {
  audio: {
    title: 'Audio-only',
    subtitle: 'What the microphone hears',
    icon: AudioLines,
    tone: 'audio'
  },
  video: {
    title: 'Video-only',
    subtitle: 'What the lips communicate',
    icon: Eye,
    tone: 'video'
  },
  audiovisual: {
    title: 'Audio-visual',
    subtitle: 'Audio + visual information',
    icon: ScanFace,
    tone: 'av'
  }
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

function Metric({ label, value }) {
  return <div className="metric"><span>{label}</span><strong>{value ?? 'N/A'}</strong></div>
}

function TimedVideo({ src, segments }) {
  const [currentCaption, setCurrentCaption] = useState('')
  const videoRef = useRef(null)

  function updateCaption() {
    const time = videoRef.current?.currentTime ?? 0
    const active = segments.find(
      segment => time >= segment.start && time <= segment.end
    )
    setCurrentCaption(active?.text || '')
  }

  return <div style={{ position: 'relative', width: '100%' }}>
    <video
      ref={videoRef}
      src={src}
      controls
      muted
      onTimeUpdate={updateCaption}
      onSeeked={updateCaption}
      style={{ width: '100%', maxHeight: 300, borderRadius: 12 }}
    />
    {currentCaption && <div style={{
      position: 'absolute',
      bottom: 48,
      left: '5%',
      width: '90%',
      padding: '10px 14px',
      background: 'rgba(0,0,0,0.82)',
      color: 'white',
      textAlign: 'center',
      borderRadius: 8,
      fontSize: 16,
      fontWeight: 600,
      pointerEvents: 'none'
    }}>
      {currentCaption}
    </div>}
  </div>
}

function ResultCard({ title, subtitle, icon: Icon, result, tone }) {
  const [copied, setCopied] = useState(false)
  const text = result?.transcript || ''
  const metrics = result?.metrics

  async function copyTranscript() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      alert('Could not copy. Please select and copy the transcript manually.')
    }
  }

  function downloadTranscript() {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.toLowerCase().replaceAll(' ', '_')}_captions.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return <article className={`result-card ${tone}`}>
    <div className="result-head">
      <div className="result-icon"><Icon size={19}/></div>
      <div><h3>{title}</h3><p>{subtitle}</p></div>
      <span className="result-state">{result ? 'Ready' : 'Waiting'}</span>
    </div>

    <div className="transcript">
      {text || 'Your generated captions will appear here after processing.'}
    </div>

    <div className="metrics">
      <Metric label="WER" value={metrics?.wer_pct == null ? 'N/A' : `${metrics.wer_pct}%`}/>
      <Metric label="CER" value={metrics?.cer_pct == null ? 'N/A' : `${metrics.cer_pct}%`}/>
      <Metric label="Word accuracy" value={metrics?.word_accuracy_pct == null ? 'N/A' : `${metrics.word_accuracy_pct}%`}/>
    </div>

    {result && text && <div style={{
      display: 'flex',
      gap: 10,
      flexWrap: 'wrap',
      marginTop: 12
    }}>
      <button className="text-button" onClick={copyTranscript}>
        {copied ? <Check size={14}/> : <Copy size={14}/>}
        {copied ? 'Copied!' : 'Copy transcript'}
      </button>
      <button className="text-button" onClick={downloadTranscript}>
        <Download size={14}/> Download transcript
      </button>
    </div>}
  </article>
}

export default function App() {
  const [file, setFile] = useState(null)
  const [reference, setReference] = useState('')
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(-1)
  const [progressValue, setProgressValue] = useState(0)
  const [currentStage, setCurrentStage] = useState('')
  const [jobStages, setJobStages] = useState([])
  const [error, setError] = useState('')
  const [data, setData] = useState(null)
  const fileInputRef = useRef(null)

  const [selectedModalities, setSelectedModalities] = useState([
    'audio', 'video', 'audiovisual'
  ])

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const selectedCount = selectedModalities.length

  function toggleModality(key) {
    if (busy) return

    setSelectedModalities(current => {
      if (current.includes(key)) {
        if (current.length === 1) return current
        return current.filter(item => item !== key)
      }

      return modalityOptions
        .map(option => option.key)
        .filter(item => current.includes(item) || item === key)
    })
  }

  function resetProcessing() {
    setData(null)
    setError('')
    setStep(-1)
    setProgressValue(0)
    setCurrentStage('')
    setJobStages([])
  }

  function chooseFile(next) {
    if (!next) return

    if (!next.type.startsWith('video/')) {
      setError('Please upload a video file.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    resetProcessing()
    setFile(next)
    setPreview(URL.createObjectURL(next))
  }

  function removeFile() {
    if (busy) return

    setFile(null)
    setPreview('')
    resetProcessing()

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  async function processVideo() {
    if (!file || busy || selectedModalities.length === 0) return

    setBusy(true)
    setError('')
    setData(null)
    setStep(0)
    setProgressValue(0)
    setCurrentStage('Uploading video')

    const form = new FormData()
    form.append('file', file)
    form.append('reference_text', reference)
    form.append('selected_modalities', selectedModalities.join(','))

    try {
      const response = await fetch(`${API}/api/process`, {
        method: 'POST',
        body: form
      })

      const submitted = await response.json()

      if (!response.ok) {
        throw new Error(submitted.detail || 'Upload failed.')
      }

      const jobId = submitted.job_id

      if (!jobId) {
        throw new Error('The backend did not return a processing job ID.')
      }

      if (Array.isArray(submitted.stages)) {
        setJobStages(submitted.stages)
      }

      while (true) {
        await delay(2000)

        const statusResponse = await fetch(`${API}/api/status/${jobId}`)
        const status = await statusResponse.json()

        if (!statusResponse.ok) {
          throw new Error(status.detail || 'Could not retrieve processing status.')
        }

        setProgressValue(status.progress ?? 0)
        setStep(status.stage_index ?? 0)
        setCurrentStage(status.stage || 'Processing')

        if (Array.isArray(status.stages)) {
          setJobStages(status.stages)
        }

        if (status.status === 'completed') {
          setData(status.result)
          setProgressValue(100)
          setStep(status.stage_index ?? 0)
          setCurrentStage('Completed')
          break
        }

        if (status.status === 'failed') {
          throw new Error(status.error || 'Video processing failed.')
        }
      }

    } catch (e) {
      setError(`${e.message} Check that the Colab backend and tunnel are running.`)
    } finally {
      setBusy(false)
    }
  }

  const results = data?.results || {}
  const visibleModalities = data?.selected_modalities || selectedModalities

  const stages = jobStages.length
    ? jobStages
    : [
        'Upload received',
        'Preparing video',
        ...visibleModalities.map(key =>
          modalityOptions.find(option => option.key === key)?.title || key
        ),
        'Comparing results'
      ]

  // Place the progress endpoint at the centre of the active stage.
  const progress = data
    ? 100
    : busy && stages.length
      ? Math.round(
          (Math.min(Math.max(step, 0), stages.length - 1) + 0.5)
          / stages.length * 100
        )
      : Math.min(100, Math.max(0, progressValue))

  const timedResult =
    results.audiovisual || results.audio || results.video

  const captionSegments =
    timedResult?.caption_segments ||
    timedResult?.segments ||
    timedResult?.timed_captions ||
    []

  return <main className="app-shell">
    <nav className="topbar">
      <a className="brand" href="#">
        <span className="brand-mark"><Waves size={20}/></span>
        voca<span>vision</span>
      </a>
      <a className="nav-link" href="#how">How it works <ChevronRight size={14}/></a>
    </nav>

    <section className="hero">
      <div className="hero-copy">
        <h1>See every word.<br/><em>Hear beyond sound.</em></h1>
        <p className="hero-description">
          One video. Three perspectives. VocaVision combines audio and lip movements to generate captions and compare recognition performance.
        </p>
        <div className="hero-pills">
          <span><AudioLines size={14}/> Audio</span>
          <span><ScanFace size={14}/> Lip movement</span>
          <span><Captions size={14}/> Captions</span>
        </div>
      </div>

      <div className="hero-art">
        <div className="orb orb-one"/>
        <div className="orb orb-two"/>
        <div className="art-card">
          <div className="wave-row">
            {Array.from({ length: 32 }, (_, i) =>
              <i key={i} style={{ height: `${12 + ((i * 17) % 37)}px` }}/>
            )}
          </div>
          <div className="art-caption">“Every voice deserves to be understood.”</div>
          <div className="art-tag"><span/> THREE-MODALITY ENGINE</div>
        </div>
      </div>
    </section>

    <section className="workspace">
      <div className="section-heading">
        <div><div className="eyebrow">01 / INPUT</div><h2>Bring your video</h2></div>
        <span className="muted-label">MP4 · MOV · WEBM</span>
      </div>

      <div className="input-grid">
        <div className="upload-panel">
          <label className="dropzone" htmlFor="video-file">
            {preview
              ? <video src={preview} controls muted/>
              : <>
                  <span className="upload-icon"><CloudUpload size={25}/></span>
                  <strong>Drop a video here</strong>
                  <span>or browse files from your device</span>
                  <small>Video file required</small>
                </>
            }
          </label>

          <input
            ref={fileInputRef}
            id="video-file"
            type="file"
            accept="video/*"
            onChange={e => chooseFile(e.target.files?.[0])}
          />

          {file && <div className="file-chip">
            <FileVideo size={16}/>
            <span>{file.name}</span>
            <b>{(file.size / 1024 / 1024).toFixed(1)} MB</b>
            {!busy && <button
              type="button"
              title="Remove video"
              aria-label="Remove video"
              onClick={removeFile}
              style={{
                border: 0,
                background: 'transparent',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                color: 'inherit',
                padding: 5
              }}
            ><X size={17}/></button>}
          </div>}

          {data && preview && captionSegments.length > 0 &&
            <div style={{ marginTop: 18 }}>
              <h3 style={{ marginBottom: 10 }}>Synchronized captions</h3>
              <TimedVideo src={preview} segments={captionSegments}/>
            </div>
          }
        </div>

        <div className="reference-panel">
          <div className="reference-title">
            <div>
              <h3>Reference transcript</h3>
              <p>Optional · needed to calculate WER, CER and word accuracy</p>
            </div>
            <span className="optional">OPTIONAL</span>
          </div>

          <textarea
            value={reference}
            onChange={e => setReference(e.target.value)}
            placeholder="Paste the exact spoken words from this video. Leave blank if you only want captions."
          />

          <div className="reference-note">
            <CircleAlert size={14}/>
            Scores are only meaningful when the reference matches the uploaded video.
          </div>

          <div className="modality-picker">
            <div className="modality-picker-heading">
              <strong>Recognition modes</strong>
              <span>{selectedCount} of 3 selected</span>
            </div>

            {modalityOptions.map(option =>
              <label className={`modality-option ${selectedModalities.includes(option.key) ? 'selected' : ''}`} key={option.key}>
                <input
                  type="checkbox"
                  checked={selectedModalities.includes(option.key)}
                  disabled={busy || (selectedCount === 1 && selectedModalities.includes(option.key))}
                  onChange={() => toggleModality(option.key)}
                />
                <span className="custom-check">
                  {selectedModalities.includes(option.key) && <Check size={12}/>}
                </span>
                <span className="modality-option-text">
                  <strong>{option.title}</strong>
                  <small>{option.description}</small>
                </span>
              </label>
            )}
          </div>

          <button
            className="primary-button"
            disabled={!file || busy || selectedCount === 0}
            onClick={processVideo}
          >
            {busy
              ? <><LoaderCircle className="spin" size={17}/> Processing {selectedCount} mode{selectedCount > 1 ? 's' : ''}…</>
              : <><Play size={16} fill="currentColor"/> Generate {selectedCount} caption{selectedCount > 1 ? 's' : ''}</>
            }
          </button>
        </div>
      </div>
    </section>

    {(busy || step >= 0) && <section className="progress-section">
      <div className="section-heading">
        <div>
          <div className="eyebrow">02 / PROCESSING</div>
          <h2>Recognition progress</h2>
        </div>
        <strong className="progress-number">{progress}%</strong>
      </div>

      <div className="progress-track" style={{ position: 'relative' }}>
        <div style={{
          width: `${progress}%`,
          transition: 'width 0.45s ease'
        }}/>
      </div>

      <div
        className="steps"
        style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}
      >
        {stages.map((stage, index) =>
          <div className={`step ${index <= step ? 'active' : ''}`} key={`${stage}-${index}`}>
            <span>
              {index < step || (!busy && data && index === stages.length - 1)
                ? <Check size={13}/>
                : index + 1
              }
            </span>
            {stage}
          </div>
        )}
      </div>

      <p className="processing-note">
        {busy
          ? `Current stage: ${currentStage}. Selected pretrained pipelines run sequentially on the cloud GPU.`
          : 'Processing completed successfully.'
        }
      </p>
    </section>}

    <section className="results-section">
      <div className="section-heading">
        <div>
          <div className="eyebrow">03 / OUTPUT</div>
          <h2>Your caption comparison</h2>
        </div>
        {data && <span className="success-label"><Check size={14}/> COMPLETE</span>}
      </div>

      <div className="results-grid">
        {visibleModalities.map(key => {
          const card = modalityCards[key]
          if (!card) return null

          return <ResultCard
            key={key}
            title={card.title}
            subtitle={card.subtitle}
            icon={card.icon}
            result={results[key]}
            tone={card.tone}
          />
        })}
      </div>

      {data && <div className="summary-strip">
        <div>
          <span>Video duration</span>
          <strong>{data.video_duration_seconds ? `${data.video_duration_seconds.toFixed(1)} sec` : '—'}</strong>
        </div>
        <div>
          <span>Total processing time</span>
          <strong>{data.total_processing_seconds?.toFixed(1) ?? '—'} sec</strong>
        </div>
        <div>
          <span>Evaluation</span>
          <strong>{reference.trim() ? 'Reference provided' : 'Reference not provided'}</strong>
        </div>
      </div>}

      {!data && <div className="empty-hint">Upload a video and select one or more recognition modes to see the outputs.</div>}
    </section>

    {error && <div className="error-banner"><CircleAlert size={17}/>{error}</div>}

    <section className="how-section" id="how">
      <div className="eyebrow">THE PIPELINE</div>
      <h2>One upload. Three ways to understand.</h2>
      <div className="how-grid">
        <div><b>01</b><h3>Upload</h3><p>Your video is securely sent to the inference backend.</p></div>
        <div><b>02</b><h3>Recognize</h3><p>Choose which pretrained Auto-AVSR configurations process the video.</p></div>
        <div><b>03</b><h3>Compare</h3><p>Selected captions and reference-based evaluation metrics appear together.</p></div>
      </div>
    </section>

    <footer>
      <a className="brand" href="#">
        <span className="brand-mark"><Waves size={18}/></span>
        voca<span>vision</span>
      </a>
    </footer>
  </main>
}
