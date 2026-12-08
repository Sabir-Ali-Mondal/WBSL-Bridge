# WBSL Bridge – Self-Improving Learning System

## First Goal
Transform the existing WBSL recognition model into a self-improving system that learns from real-world usage and continuously improves recognition accuracy.

## 1. Continuous Data Collection & Reward-Based Learning
- Collect landmark sequences (64 × 98), predictions, confidence scores and DTW results during usage.
- Ask users whether predictions are correct.
- Give positive rewards for correct predictions and negative rewards for incorrect predictions.
- Collect corrected glosses and store verified examples.
- Build an experience database to improve future recognition using DTW matching.

## 2. Automatic Model Improvement & Reinforcement Learning
- Periodically fine-tune the existing BiLSTM using newly verified examples and original training data.
- Use multiple training epochs when sufficient new data is available.
- Develop an RL agent (Contextual Bandit) to learn when to accept, reject or request another attempt.
- Automatically evaluate new models and export improved ONNX versions.
- Deploy only validated improvements while keeping the previous model for rollback.

**Expected Outcome:** A continuously learning WBSL recognition system that improves through real-world data, user feedback and periodic model training.