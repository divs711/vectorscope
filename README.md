# VectorScope

VectorScope is an interactive PDF exploration app.

Upload a PDF, watch its content appear as a live 2D semantic map, and run searches that highlight the most relevant chunks in real time.

## Features

- Upload PDF documents
- Automatic text chunking and embedding generation
- Live 2D visualization of document chunks
- Real-time query projection and nearest-neighbor highlighting
- Smooth interactive canvas with hover and selection details

## Stack

- Backend: FastAPI, FAISS, sentence-transformers, UMAP, WebSockets
- Frontend: React, Vite, TypeScript, D3

## Project Structure

```text
backend/
frontend/
```

## Requirements

- Python 3.11+
- Node.js 20+
- npm

## Backend Setup

From the project root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload
```

The backend will run at:

```text
http://localhost:8000
```

Quick check:

```bash
curl http://localhost:8000/health
```

## Frontend Setup

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend will run at:

```text
http://localhost:5173
```

## Environment Variables

These are optional.

Frontend:

- `VITE_API_URL`
  - default: `http://localhost:8000`
- `VITE_WS_URL`
  - default: `ws://localhost:8000/ws`

## How To Use

1. Start the backend.
2. Start the frontend.
3. Open the app in your browser.
4. Upload a PDF.
5. Wait for points to stream into the visualization.
6. Enter a query in the search bar.
7. Inspect highlighted results in the canvas and side panel.

## API Overview

### REST

- `POST /upload`
  - upload a PDF file
- `POST /query`
  - submit a text query
- `GET /points`
  - fetch the current point set

### WebSocket

- `/ws`
  - streams live embedding and query updates to the frontend

## Notes

- The first embedding request may take longer because the sentence-transformer model may need to download/load.
- The current MVP stores document state in memory.
- Uploading a new PDF replaces the previous document in the running backend.

## Troubleshooting

### Frontend does not connect

Check:

- backend is running on port `8000`
- frontend is using the correct `VITE_API_URL` and `VITE_WS_URL`

### Upload succeeds but no points appear

Check:

- the PDF contains extractable text
- backend logs for errors
- browser devtools network tab for WebSocket activity

### Query button does nothing

Check:

- a document has already been uploaded
- backend is still running
- the query request returns `200`

## Internal Documentation

For the deeper architecture and debugging guide, see [INTERNAL_GUIDE.md](/Users/divyanshsahu/Developer/VectorScope/INTERNAL_GUIDE.md).
