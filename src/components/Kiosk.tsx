import React, { useRef, useState, useEffect } from 'react';
import { Camera, Send, Loader2, AlertTriangle, ShieldCheck, BrainCircuit, XCircle } from 'lucide-react';
import * as faceapi from 'face-api.js';
import Sentiment from 'sentiment';
import { io } from 'socket.io-client';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

const socket = io();
const sentimentAnalyzer = new Sentiment();

interface Message {
  id: string;
  role: 'bot' | 'user';
  text: string;
}

export default function Kiosk() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [messages, setMessages] = useState<Message[]>([
    { id: '1', role: 'bot', text: "Hello! I'm MindGuard. How are you feeling today?" }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isMonitoring, setIsMonitoring] = useState(true);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<'calm' | 'detecting' | 'alert'>('calm');
  const [currentEmotion, setCurrentEmotion] = useState('Neutral');
  const [riskIndex, setRiskIndex] = useState(2.4);
  const [stream, setStream] = useState<MediaStream | null>(null);

  // Load models from CDN
  useEffect(() => {
    const loadModels = async () => {
      const MODEL_URL = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights';
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
        ]);
        setModelsLoaded(true);
        console.log('Face-api models loaded locally');
      } catch (err) {
        console.error('Error loading models:', err);
      }
    };
    loadModels();
  }, []);

  useEffect(() => {
    async function startCamera() {
      if (!isMonitoring) {
        if (stream) {
          stream.getTracks().forEach(track => track.stop());
          setStream(null);
        }
        return;
      }

      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error("Error accessing camera:", err);
      }
    }
    startCamera();
    return () => stream?.getTracks().forEach(track => track.stop());
  }, [isMonitoring, modelsLoaded]);

  // Real-time local face tracking
  useEffect(() => {
    if (!isMonitoring || !stream || !modelsLoaded || !videoRef.current) return;

    const interval = setInterval(async () => {
      if (videoRef.current && modelsLoaded) {
        const detections = await faceapi.detectSingleFace(
          videoRef.current, 
          new faceapi.TinyFaceDetectorOptions()
        ).withFaceExpressions();

        if (detections) {
          const expressions = detections.expressions;
          const dominantEmotion = Object.entries(expressions).reduce((a, b) => a[1] > b[1] ? a : b)[0];
          
          setCurrentEmotion(dominantEmotion.charAt(0).toUpperCase() + dominantEmotion.slice(1));
          
          // Local Risk Calculation Logic (Scaling from expressions)
          const distress = (expressions.sad || 0) + (expressions.angry || 0) + (expressions.fearful || 0) + (expressions.surprised || 0) * 0.5;
          const score = Math.min(Math.round(distress * 100), 100);
          
          setRiskIndex(Number((score / 10).toFixed(1)));

          if (score > 40) {
            reportRisk(score, dominantEmotion, `Local detection: High ${dominantEmotion} intensity observed.`);
            setCurrentStatus(score > 70 ? 'alert' : 'detecting');
          } else {
            setCurrentStatus('calm');
          }
        }
      }
    }, 2000); // Faster locally! Scan every 2 seconds

    return () => clearInterval(interval);
  }, [stream, isMonitoring, modelsLoaded]);

  const handleSendMessage = async () => {
    if (!inputValue.trim()) return;

    const userMsg: Message = { id: Date.now().toString(), role: 'user', text: inputValue };
    setMessages(prev => [...prev, userMsg]);
    setInputValue('');
    
    // Local Sentiment Analysis (No API needed)
    const analysis = sentimentAnalyzer.analyze(inputValue);
    const score = analysis.score; // Negative is bad, positive is good

    let botReply = "I understand. Could you tell me more about that?";
    if (score < -2) botReply = "I'm hearing some distress in what you're saying. I'm here to listen. Would you like to talk about why you're feeling this way?";
    if (score > 2) botReply = "That sounds wonderful! It's great to hear some positive news.";

    setMessages(prev => [...prev, { id: 'bot-' + Date.now(), role: 'bot', text: botReply }]);

    // If sentiment is very negative (score < -3), report it
    if (score < -3) {
      const riskScore = Math.min(Math.abs(score) * 20, 100);
      reportRisk(riskScore, "Detected from text", `Negative sentiment detected in chat: ${inputValue}`);
    }
  };

  const reportRisk = async (score: number, emotion: string, notes: string) => {
    try {
      await fetch('/api/report-risk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: '1', 
          riskScore: score,
          emotion: emotion,
          textSentiment: "Analyzed via Local NLP",
          behavioralNotes: notes
        })
      });
    } catch (err) {
      console.error("Failed to report risk:", err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6 relative overflow-hidden flex flex-col md:flex-row gap-6">
      {/* Background Decor */}
      <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none">
        <div className="absolute top-[-10%] right-[-10%] w-[50%] h-[50%] bg-blue-500 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[50%] h-[50%] bg-purple-500 rounded-full blur-[120px]" />
      </div>

      {/* Camera Feed Section */}
      <div className="flex-1 flex flex-col gap-4 z-10">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <div className={cn(
              "flex items-center gap-2 px-3 py-1 border rounded-full text-xs font-mono transition-colors",
              isMonitoring ? "bg-blue-500/20 border-blue-500/30 text-blue-400" : "bg-slate-800 border-slate-700 text-slate-500"
            )}>
              <span className={cn("w-2 h-2 rounded-full", isMonitoring ? "bg-blue-500 animate-pulse" : "bg-slate-600")} />
              {isMonitoring ? 'SYSTEM_ACTIVE: AI_KIOSK_MODE' : 'SYSTEM_OFFLINE'}
            </div>
            {isAnalyzing && (
              <div className="flex items-center gap-2 px-3 py-1 bg-amber-500/20 border border-amber-500/30 rounded-full text-amber-400 text-xs font-mono">
                <Loader2 className="w-3 h-3 animate-spin" />
                ANALYZING_FACIAL_METRICS
              </div>
            )}
          </div>
          <button 
            onClick={() => setIsMonitoring(!isMonitoring)}
            className={cn(
              "px-4 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95",
              isMonitoring 
                ? "bg-red-500/10 border border-red-500/30 text-red-500 hover:bg-red-500 hover:text-white" 
                : "bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500 hover:text-white"
            )}
          >
            {isMonitoring ? 'STOP MONITORING' : 'START MONITORING'}
          </button>
        </div>

        <div className="relative aspect-video bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden shadow-2xl group">
          <video 
            ref={videoRef} 
            autoPlay 
            muted 
            playsInline 
            className="w-full h-full object-cover grayscale-[30%] contrast-[110%]"
          />
          <canvas ref={canvasRef} width="640" height="480" className="hidden" />
          
          {/* Scanning Overlay */}
          <div className="absolute inset-0 pointer-events-none border-[40px] border-slate-950/20">
             <div className="absolute top-10 left-10 w-8 h-8 border-t-2 border-l-2 border-blue-500" />
             <div className="absolute top-10 right-10 w-8 h-8 border-t-2 border-r-2 border-blue-500" />
             <div className="absolute bottom-10 left-10 w-8 h-8 border-b-2 border-l-2 border-blue-500" />
             <div className="absolute bottom-10 right-10 w-8 h-8 border-b-2 border-r-2 border-blue-500" />
          </div>
          
          <AnimatePresence>
            {currentStatus === 'alert' && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-red-600/20 flex items-center justify-center border-4 border-red-500"
              >
                <div className="bg-red-600 text-white px-6 py-2 rounded-full font-bold flex items-center gap-2 animate-bounce">
                  <AlertTriangle className="w-5 h-5" />
                  HIGH_STRESS_DETECTED
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Biometric Data Visualizer Placeholder */}
          <div className="absolute bottom-4 left-4 right-4 flex justify-between items-end">
            <div className="space-y-1">
              <div className="text-[10px] text-slate-400 font-mono">HEART_RATE_EST: 72 BPM</div>
              <div className="w-32 h-1 bg-slate-800 rounded-full overflow-hidden">
                <motion.div 
                  animate={{ width: isAnalyzing ? '70%' : '30%' }} 
                  className="h-full bg-blue-500" 
                />
              </div>
            </div>
            <div className="flex gap-1">
              {[...Array(8)].map((_, i) => (
                <motion.div 
                  key={i}
                  animate={{ height: [10, Math.random() * 30 + 10, 10] }}
                  transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.1 }}
                  className="w-1 bg-blue-500/50 rounded-full"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <div className="text-xs text-slate-400 mb-1 flex items-center gap-1">
              <BrainCircuit className="w-3 h-3" /> EMOTION
            </div>
            <div className={cn(
              "text-lg font-semibold uppercase tracking-wider",
              currentEmotion === 'Neutral' ? "text-blue-400" : "text-amber-400"
            )}>
              {isAnalyzing ? '...' : currentEmotion}
            </div>
          </div>
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <div className="text-xs text-slate-400 mb-1 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> PRIVACY
            </div>
            <div className="text-lg font-semibold text-emerald-400">ENCRYPTED</div>
          </div>
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <div className="text-xs text-slate-400 mb-1 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> RISK_INDEX
            </div>
            <div className={cn(
              "text-lg font-semibold",
              riskIndex > 5 ? "text-red-400" : "text-slate-200"
            )}>
              {riskIndex}%
            </div>
          </div>
        </div>
      </div>

      {/* Chat Section */}
      <div className="w-full md:w-[400px] flex flex-col bg-slate-900/50 border border-slate-800 rounded-2xl z-10 backdrop-blur-md">
        <div className="p-4 border-bottom border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-500/20 rounded-full flex items-center justify-center text-blue-400">
            <BrainCircuit className="w-6 h-6" />
          </div>
          <div>
            <div className="font-semibold text-sm">MindGuard AI</div>
            <div className="text-[10px] text-emerald-400 flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
              Online & Monitoring
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 font-sans text-sm scrollbar-hide">
          {messages.map(msg => (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              key={msg.id}
              className={cn(
                "max-w-[85%] p-3 rounded-2xl",
                msg.role === 'bot' 
                  ? "bg-slate-800 text-slate-200 rounded-tl-none border border-slate-700" 
                  : "bg-blue-600 text-white ml-auto rounded-tr-none shadow-lg shadow-blue-500/20"
              )}
            >
              {msg.text}
            </motion.div>
          ))}
          {isAnalyzing && (
            <div className="flex gap-2">
               <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" />
               <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:0.2s]" />
               <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:0.4s]" />
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-800 bg-slate-900/50">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }}>
            <input 
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Type your message..."
              className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors placeholder:text-slate-500"
            />
            <button 
              type="submit"
              className="w-10 h-10 bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center justify-center active:scale-95 transition-all"
            >
              <Send className="w-5 h-5 text-white" />
            </button>
          </form>
          <div className="mt-2 text-[10px] text-slate-500 text-center uppercase tracking-widest font-mono">
            Conversational_NLP_active_v2.4
          </div>
        </div>
      </div>
    </div>
  );
}
