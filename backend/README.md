# FastAPI backend

The backend is started by the Colab notebook after it configures Auto-AVSR and loads all three pipelines.

Endpoints:
- `GET /api/health`
- `POST /api/process` with multipart fields `file` and `reference_text`

WER/CER/word accuracy are only calculated when a reference transcript is supplied.
