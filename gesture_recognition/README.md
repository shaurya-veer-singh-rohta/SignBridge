# Real-Time ISL Hand Gesture Recognition

This module trains and runs a real-time Indian Sign Language (ISL) hand gesture recognition system using the provided dataset (`/Users/shauryaveersinghrohta/Downloads/dataset_ISL`) and your MacBook's live webcam.

## Deliverables & Files
1. `inspect_dataset.py` — Validates images, counts classes/samples, inspects dimensions, and writes `data/dataset_summary.json`.
2. `preprocess.py` — Extracts CLAHE-normalized HOG (1,764 dims) + 16x16 intensity & Sobel gradient features (2,276 dims total) and creates a stratified 80/20 train/test split in `data/preprocessed_isl.npz`.
3. `train.py` — Trains a `StandardScaler + MLPClassifier(256, 128)` model on the training split and saves `models/isl_gesture_model.joblib`.
4. `evaluate.py` — Evaluates the saved model on the held-out 20% test split and writes `models/evaluation_report.json`.
5. `models/isl_gesture_model.joblib` — Saved trained model artifact.
6. `webcam_app.py` — Real-time webcam recognition app with Start Camera, Stop Camera, Clear Text, Space, Backspace, live hand detection overlay, predicted gesture, confidence, and debounced English letter/word output.
7. `requirements.txt` — Python dependencies (`numpy`, `opencv-python`, `scikit-learn`, `joblib`, `Pillow`).

---

## Setup & Execution

### 1. Install Dependencies
```bash
pip3 install -r gesture_recognition/requirements.txt
```

### 2. Inspect, Preprocess, Train & Evaluate on Your Dataset
```bash
python3 gesture_recognition/inspect_dataset.py --dataset /Users/shauryaveersinghrohta/Downloads/dataset_ISL
python3 gesture_recognition/preprocess.py --dataset /Users/shauryaveersinghrohta/Downloads/dataset_ISL
python3 gesture_recognition/train.py
python3 gesture_recognition/evaluate.py
```

### 3. Start the Real-Time Webcam Recognition Application
**Option A — Local Web Interface (Recommended on macOS):**
```bash
python3 gesture_recognition/webcam_app.py
```
Then open **http://127.0.0.1:8090** in your browser and click **Start Camera**.

**Option B — Native OpenCV Desktop Window:**
```bash
python3 gesture_recognition/webcam_app.py --native
```
Controls: `Space` (add space), `Backspace` (delete last character), `c` (clear text), `q` (quit).
