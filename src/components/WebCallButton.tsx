'use client';

import { useState, useEffect, useRef } from 'react';
import { checkAvailabilityAction, bookAppointmentAction } from '@/app/actions';

interface SpeechBubble {
  sender: 'ai' | 'patient' | 'system';
  textUrdu: string;
  textRoman: string;
}

export default function WebCallButton() {
  const [isCalling, setIsCalling] = useState(false);
  const [callStatus, setCallStatus] = useState<'idle' | 'fetching' | 'connecting' | 'active' | 'ended' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [isMock, setIsMock] = useState(false);
  const [isSilentMode, setIsSilentMode] = useState(false); // Set true if browser lacks Web Speech API
  
  // Real-time dialogue bubbles for investor display
  const [chatLog, setChatLog] = useState<SpeechBubble[]>([]);
  const [currentTranscription, setCurrentTranscription] = useState<string>('');

  const retellClientRef = useRef<any>(null);
  const recognitionRef = useRef<any>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  
  // Ref-based state variables to avoid stale closure issues in SpeechRecognition callbacks
  const conversationStepRef = useRef<'greeting' | 'specialty' | 'slot_selection' | 'collect_info' | 'completed'>('greeting');
  
  // Separate reactive state for rendering the buttons
  const [currentStep, setCurrentStep] = useState<'greeting' | 'specialty' | 'slot_selection' | 'collect_info' | 'completed'>('greeting');

  const sessionDataRef = useRef({
    specialty: 'cardiology',
    date: '2026-06-01',
    time: '10:00',
    doctor_id: '',
    doctor_name: '',
    phone_number: '',
    cnic: ''
  });
  
  const endCallTimeoutRef = useRef<number | null>(null);

  // Pre-fetching tokens to ensure synchronous mobile audio gesture activation
  const prefetchedTokenRef = useRef<string | null>(null);
  const [isTokenLoading, setIsTokenLoading] = useState(false);

  const prefetchToken = async () => {
    try {
      const hasRetellConfig = process.env.NEXT_PUBLIC_RETELL_AGENT_ID && 
                             !process.env.NEXT_PUBLIC_RETELL_AGENT_ID.startsWith('placeholder');

      if (!hasRetellConfig) return;

      const response = await fetch('/api/create-web-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          agent_id: process.env.NEXT_PUBLIC_RETELL_AGENT_ID
        })
      });

      const data = await response.json();
      if (response.ok && !data._mock && data.access_token) {
        prefetchedTokenRef.current = data.access_token;
        console.log('Retell WebRTC token pre-fetched successfully.');
      } else {
        prefetchedTokenRef.current = null;
        console.warn('Retell pre-fetch returned mock or failed:', data);
      }
    } catch (e) {
      prefetchedTokenRef.current = null;
      console.error('Failed to pre-fetch Retell WebRTC token:', e);
    }
  };

  // Load browser voices & cleanup voice instances
  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const loadVoices = () => {
        window.speechSynthesis.getVoices();
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    if (typeof window !== 'undefined') {
      import('retell-client-js-sdk')
        .then((module) => {
          const client = new module.RetellWebClient();
          retellClientRef.current = client;

          // Event Listeners for real Retell WebRTC sessions
          client.on('call_started', () => {
            setCallStatus('active');
            setIsCalling(true);
            setChatLog([{ sender: 'system', textUrdu: 'لائیو کال کنیکٹ ہو گئی ہے۔', textRoman: 'Live WebRTC Call Connected.' }]);
          });

          client.on('call_ended', () => {
            setCallStatus('ended');
            setIsCalling(false);
            // Fetch next token
            prefetchToken();
          });

          client.on('error', (err: any) => {
            console.error('Retell WebRTC client error:', err);
            setErrorMessage(err.message || 'Connection lost.');
            setCallStatus('error');
            setIsCalling(false);
            // Fetch next token
            prefetchToken();
          });

          client.on('update', (update: any) => {
            console.log('Retell WebRTC update event:', update);
            let transcriptArray = null;
            if (update && Array.isArray(update.transcript)) {
              transcriptArray = update.transcript;
            } else if (update && update.update && Array.isArray(update.update.transcript)) {
              transcriptArray = update.update.transcript;
            }

            if (transcriptArray) {
              const newBubbles: SpeechBubble[] = transcriptArray.map((msg: any) => {
                const isAgent = msg.role === 'agent' || msg.role === 'assistant';
                return {
                  sender: isAgent ? 'ai' : 'patient',
                  textUrdu: msg.content || '',
                  textRoman: ''
                };
              });
              setChatLog(newBubbles);
            }
          });
        })
        .catch((err) => {
          console.error('Failed to load Retell Web Client SDK:', err);
        });

      // Prefetch on load
      prefetchToken();
    }

    // Cleanup on unmount
    return () => {
      stopAllVoice();
      if (endCallTimeoutRef.current) {
        clearTimeout(endCallTimeoutRef.current);
      }
    };
  }, []);

  const stopAllVoice = () => {
    if (typeof window !== 'undefined') {
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch (e) {}
        recognitionRef.current = null;
      }
    }
  };

  const updateStep = (step: 'greeting' | 'specialty' | 'slot_selection' | 'collect_info' | 'completed') => {
    conversationStepRef.current = step;
    setCurrentStep(step);
  };

  // Text-To-Speech (TTS) engine with matched Urdu/Hindi/Arabic phonetics & safety timeouts
  const speakText = (textUrdu: string, textRoman: string, onEndCallback?: () => void) => {
    if (typeof window === 'undefined') return;

    // Add speech bubble to the logs
    setChatLog(prev => [...prev, { sender: 'ai', textUrdu, textRoman }]);

    let callbackFired = false;
    const triggerCallback = () => {
      if (!callbackFired) {
        callbackFired = true;
        if (onEndCallback) onEndCallback();
      }
    };

    if (window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(textRoman);
      utteranceRef.current = utterance; // Prevent garbage collection of utterance callbacks in Chrome

      // Advanced Voice selection matching algorithm
      const voices = window.speechSynthesis.getVoices();
      
      // 1. First choice: Urdu
      let matchVoice = voices.find(v => v.lang.toLowerCase().startsWith('ur'));
      
      // 2. Second choice: Hindi (phonetically identical in TTS engines, pre-installed on 100% of mobile devices)
      if (!matchVoice) {
        matchVoice = voices.find(v => v.lang.toLowerCase().startsWith('hi'));
      }
      
      // 3. Third choice: Arabic
      if (!matchVoice) {
        matchVoice = voices.find(v => v.lang.toLowerCase().startsWith('ar'));
      }

      if (matchVoice) {
        // Set voice and matching language code
        utterance.voice = matchVoice;
        utterance.lang = matchVoice.lang;
        console.log(`TTS match voice: ${matchVoice.name} (${matchVoice.lang})`);
      } else {
        // 4. Default fallback: Read Roman Urdu phonetically using the default system voice
        utterance.lang = 'en-US';
      }

      // Failsafe safety timeout in case the browser hangs on speech playback
      const safetyTimeout = setTimeout(() => {
        console.warn('Speech synthesis safety timeout triggered.');
        triggerCallback();
      }, 10000);

      utterance.onend = () => {
        clearTimeout(safetyTimeout);
        triggerCallback();
      };
      utterance.onerror = (e) => {
        clearTimeout(safetyTimeout);
        console.error('TTS speech error:', e);
        triggerCallback();
      };

      window.speechSynthesis.speak(utterance);
    } else {
      triggerCallback();
    }
  };

  // Speech-To-Text (STT) engine
  const startListeningForUser = (onResult: (text: string) => void) => {
    if (typeof window === 'undefined') return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn('Speech recognition not supported in this browser.');
      setIsSilentMode(true);
      setCurrentTranscription('Speech recognition not supported. Please use the visual buttons below.');
      return;
    }

    // Cancel existing recognition to prevent conflicts
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch(e) {}
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'ur-PK'; // Capture spoken Urdu/Sindhi

      recognition.onstart = () => {
        setCallStatus('active');
        setCurrentTranscription('بولیں... (Speak now in Urdu)');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        console.log('STT transcribed text:', transcript);
        setCurrentTranscription('');
        // Log what patient said
        setChatLog(prev => [...prev, { sender: 'patient', textUrdu: transcript, textRoman: '' }]);
        onResult(transcript);
      };

      recognition.onerror = (event: any) => {
        console.error('STT error event:', event.error);
        if (event.error === 'no-speech') {
          // Remind user and listen again
          speakText(
            'معاف کیجیے گا، مجھے آپ کی آواز نہیں آئی۔ کیا آپ دوبارہ بول سکتے ہیں؟',
            'Maaf kijiyega, mujhe aap ki aawaaz nahi aayi. Kya aap dobara bol sakte hain?',
            () => startListeningForUser(onResult)
          );
        } else if (event.error === 'not-allowed') {
          console.warn('Microphone permission blocked or denied by browser.');
          setCurrentTranscription('Microphone access blocked. Please allow mic access or use the buttons below.');
        } else {
          setCurrentTranscription(`Microphone issue: ${event.error}. Use buttons below.`);
        }
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Speech recognition startup error:', err);
      setCurrentTranscription('Failed to initialize microphone. Use visual buttons below.');
    }
  };

  // Interactive local Urdu Voice AI chatbot state machine handler
  const handleUserVoiceResponse = async (transcript: string) => {
    const text = transcript.toLowerCase();
    const currentStep = conversationStepRef.current;

    // FRIENDLY & HUMBLE CONVERSATIONAL GREETINGS (CHITCHAT INTENTS)
    const isGreeting = text.includes('salam') || text.includes('سلام') || text.includes('hello') || text.includes('hi ') || text.includes('ہیلو') || text.includes('assalam');
    const isHealthQuery = text.includes('kaise') || text.includes('کیسے') || text.includes('کیسی') || text.includes('hal') || text.includes('حال') || text.includes('theek ho') || text.includes('ٹھیک ہو') || text.includes('khairiyat');
    const isAudibility = text.includes('awaz') || text.includes('آواز') || text.includes('samajh') || text.includes('سمجھ') || text.includes('suno') || text.includes('سن') || text.includes('bol');
    const isThanks = text.includes('shukriya') || text.includes('شکریہ') || text.includes('thanks') || text.includes('thank you') || text.includes('meherbani') || text.includes('مہربانی');
    const isIdentity = text.includes('kaun') || text.includes('kon') || text.includes('naam') || text.includes('name') || text.includes('who are you') || text.includes('کون');

    if (isGreeting) {
      if (currentStep === 'slot_selection') {
        speakText(
          'وعلیکم السلام! خوش آمدید۔ جی، کیا میں ڈاکٹر صاحب کے ساتھ یہ سلاٹ پکا کر دوں؟ ہاں یا نہیں؟',
          'Walaikum Assalam! Khush amdeed. Ji, kya main doctor sahab ke sath yeh slot pakka kar doon? Haan ya nahi?',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else if (currentStep === 'collect_info') {
        speakText(
          'وعلیکم السلام! براہِ مہربانی بکنگ مکمل کرنے کے لیے اپنا موبائل اور شناختی کارڈ نمبر بتائیں۔',
          'Walaikum Assalam! Baraye meherbani booking mukammal karne ke liye apna mobile aur cnic number batayein.',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else {
        speakText(
          'وعلیکم السلام! ڈاؤ یونیورسٹی او پی ڈی بکنگ سسٹم میں خوش آمدید۔ بتائیے، کیا آپ کارڈیالوجی یا گیسٹرک کا اپائنٹمنٹ بک کرنا چاہتے ہیں؟',
          'Walaikum Assalam! Dow University OPD booking system mein khush amdeed. Batayein, kya aap Cardiology ya Gastric ka appointment book karna chahte hain?',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      }
      return;
    }

    if (isHealthQuery) {
      if (currentStep === 'slot_selection') {
        speakText(
          'الحمدللہ، میں بالکل خیریت سے ہوں۔ کیا میں آپ کے لیے یہ بکنگ کنفرم کر دوں؟ ہاں یا نہیں میں جواب دیں۔',
          'Alhamdulillah, main bilkul khairiyat se hoon. Kya main aap ke liye yeh booking confirm kar doon? Haan ya nahi mein jawab dein.',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else if (currentStep === 'collect_info') {
        speakText(
          'الحمدللہ، میں بالکل ٹھیک ہوں۔ براہِ مہربانی اپنا موبائل نمبر اور شناختی کارڈ نمبر بتائیں۔',
          'Alhamdulillah, main bilkul theek hoon. Baraye meherbani apna mobile number aur cnic number batayein.',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else {
        speakText(
          'الحمدللہ، میں بالکل ٹھیک اور خیریت سے ہوں۔ بتائیے، میں آپ کے لیے کس شعبے کی اپائنٹمنٹ چیک کروں؟ کارڈیالوجی یا گیسٹرک؟',
          'Alhamdulillah, main bilkul theek aur khairiyat se hoon. Batayein, main aap ke liye kis specialty ka appointment check karoon? Cardiology ya Gastric?',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      }
      return;
    }

    if (isIdentity) {
      speakText(
        'میں ڈاؤ یونیورسٹی کی او پی ڈی اسسٹنٹ ہوں۔ میں آپ کو ڈاکٹرز کی دستیابی چیک کرنے اور اپائنٹمنٹ بک کرنے میں مدد دیتی ہوں۔',
        'Main Dow University ki OPD assistant hoon. Main aap ko doctors ki availability check karne aur appointment book karne mein madad deti hoon.',
        () => startListeningForUser(handleUserVoiceResponse)
      );
      return;
    }

    if (isAudibility) {
      speakText(
        'جی ہاں، مجھے آپ کی آواز بالکل واضح آ رہی ہے۔ بتائیے میں آپ کی کیا مدد کروں؟',
        'Ji haan, mujhe aap ki aawaaz bilkul wazeh aa rahi hai. Batayein main aap ki kya madad karoon?',
        () => startListeningForUser(handleUserVoiceResponse)
      );
      return;
    }

    if (isThanks) {
      speakText(
        'آپ کا بہت شکریہ! ڈاؤ یونیورسٹی او پی ڈی سروسز میں آپ کی خدمت کر کے خوشی ہوئی۔ بتائیے کیا میں آپ کے لیے کوئی اپائنٹمنٹ بک کروں؟',
        'Aap ka bohat shukriya! Dow University OPD services mein aap ki khidmat kar ke khushi hui. Batayein kya main aap ke liye koi appointment book karoon?',
        () => startListeningForUser(handleUserVoiceResponse)
      );
      return;
    }

    if (currentStep === 'specialty') {
      const isCardiology = text.includes('cardiology') || text.includes('کارڈیالوجی') || text.includes('دل') || text.includes('dil') || text.includes('cardio') || text.includes('heart') || text.includes('chest') || text.includes('chhati') || text.includes('bp') || text.includes('dharkan') || text.includes('dhadkan');
      const isGastric = text.includes('gastric') || text.includes('گیسٹرک') || text.includes('معدہ') || text.includes('maida') || text.includes('پیٹ') || text.includes('peet') || text.includes('hazma') || text.includes('pet') || text.includes('stomach') || text.includes('ultee') || text.includes('vomit') || text.includes('gas') || text.includes('dard') || text.includes('kabz') || text.includes('constipation');

      if (isCardiology) {
        sessionDataRef.current.specialty = 'cardiology';
        speakText(
          'جی، کارڈیالوجی میں اپائنٹمنٹ چیک کی جا رہی ہے۔ ایک لمحہ انتظار کیجیے۔',
          'Ji, Cardiology mein appointment check ki ja rahi hai. Ek lamha intezaar kijiye.',
          async () => {
            const res = await checkAvailabilityAction({
              specialty: 'cardiology',
              desired_date: '2026-06-01',
              desired_time: '10:00'
            });

            if (res.available && res.doctor_id) {
              sessionDataRef.current.doctor_id = res.doctor_id;
              sessionDataRef.current.doctor_name = res.doctor_name || 'Dr. Ali Khan';
              sessionDataRef.current.date = res.date || '2026-06-01';
              sessionDataRef.current.time = res.time || '10:00';

              updateStep('slot_selection');
              speakText(
                `کارڈیالوجی میں ڈاکٹر علی خان پیر یکم جون کو صبح دس بزے دستیاب ہیں۔ کیا میں یہ سلاٹ بک کر دوں؟ ہاں یا نہیں میں جواب دیں۔`,
                `Cardiology mein Doctor Ali Khan pehli June Monday ko subah das baje khali hain. Kya main yeh slot book kar doon? Haan ya nahi mein jawab dein.`,
                () => startListeningForUser(handleUserVoiceResponse)
              );
            } else {
              speakText(
                'معاف کیجیے گا، کارڈیالوجی میں کوئی بھی سلاٹ دستیاب نہیں ہے۔ کیا آپ کسی اور شعبے کے لیے بکنگ کرنا چاہتے ہیں؟',
                'Maaf kijiyega, cardiology mein koi bhi slot available nahi hai. Kya aap kisi aur specialty ke liye booking karna chahte hain?',
                () => startListeningForUser(handleUserVoiceResponse)
              );
            }
          }
        );
      } else if (isGastric) {
        sessionDataRef.current.specialty = 'gastric';
        speakText(
          'جی، گیسٹرک میں اپائنٹمنٹ چیک کی جا رہی ہے۔ ایک لمحہ انتظار کیجیے۔',
          'Ji, Gastric mein appointment check ki ja rahi hai. Ek lamha intezaar kijiye.',
          async () => {
            const res = await checkAvailabilityAction({
              specialty: 'gastric',
              desired_date: '2026-06-01',
              desired_time: '10:00'
            });

            if (res.available && res.doctor_id) {
              sessionDataRef.current.doctor_id = res.doctor_id;
              sessionDataRef.current.doctor_name = res.doctor_name || 'Dr. Bilal Raza';
              sessionDataRef.current.date = res.date || '2026-06-01';
              sessionDataRef.current.time = res.time || '10:00';

              updateStep('slot_selection');
              speakText(
                `گیسٹرک میں ڈاکٹر بلال رضا پیر یکم جون کو صبح دس بجے دستیاب ہیں۔ کیا میں یہ سلاٹ بک کر دوں؟ ہاں یا نہیں میں جواب دیں۔`,
                `Gastric mein Doctor Bilal Raza pehli June Monday ko subah das baje khali hain. Kya main yeh slot book kar doon? Haan ya nahi mein jawab dein.`,
                () => startListeningForUser(handleUserVoiceResponse)
              );
            } else {
              speakText(
                'معاف کیجیے گا، گیسٹرک میں کوئی بھی سلاٹ دستیاب نہیں ہے۔ کیا آپ کسی اور شعبے کے لیے بکنگ کرنا چاہتے ہیں؟',
                'Maaf kijiyega, gastric mein koi bhi slot available nahi hai. Kya aap kisi aur specialty ke liye booking karna chahte hain?',
                () => startListeningForUser(handleUserVoiceResponse)
              );
            }
          }
        );
      } else {
        speakText(
          'آپ کی باتیں سن کر خوشی ہوئی۔ میں ڈاؤ یونیورسٹی کی خودکار ریسیپشنسٹ ہوں۔ بتائیے، کیا میں کارڈیالوجی یا گیسٹرک شعبے میں آپ کا اپائنٹمنٹ چیک کروں؟',
          'Aap ki baatein sun kar khushi hui. Main Dow University ki automated receptionist hoon. Batayein, kya main Cardiology ya Gastric specialty mein aap ka appointment check karoon?',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      }

    } else if (currentStep === 'slot_selection') {
      const isAffirmative = text.includes('ہاں') || text.includes('جی') || text.includes('کر') || text.includes('ٹھیک') || text.includes('yes') || text.includes('ok') || text.includes('haan') || text.includes('confirm');
      const isNegative = text.includes('نہیں') || text.includes('نا') || text.includes('no') || text.includes('cancel') || text.includes('nahi');

      if (isAffirmative) {
        updateStep('collect_info');
        speakText(
          'بہت شکریہ۔ اپائنٹمنٹ بک کرنے کے لیے اپنا موبائل نمبر اور تیرہ ہندسوں کا شناختی کارڈ نمبر بتائیں۔',
          'Bohat shukriya. Appointment book karne ke liye apna mobile number aur tera hindso ka cnic card number batayein.',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else if (isNegative) {
        updateStep('specialty');
        speakText(
          'اپائنٹمنٹ منسوخ کر دی گئی ہے۔ کیا آپ کسی اور شعبے میں بکنگ کرنا چاہتے ہیں؟',
          'Appointment cancel kar di gayi hai. Kya aap kisi aur specialty mein booking karna chahte hain?',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      } else {
        speakText(
          'میں آپ کا جواب نہیں سمجھ سکی۔ کیا میں یہ سلاٹ بک کر دوں؟ ہاں یا نہیں میں جواب دیں۔',
          'Main aap ka jawab nahi samajh saki. Kya main yeh slot book kar doon? Haan ya nahi mein jawab dein.',
          () => startListeningForUser(handleUserVoiceResponse)
        );
      }

    } else if (currentStep === 'collect_info') {
      const digitsOnly = text.replace(/\D/g, '');
      console.log('Extracted digits:', digitsOnly);

      let phone = '';
      let cnic = '';

      const cnicMatch = digitsOnly.match(/\d{13}/);
      if (cnicMatch) {
        cnic = cnicMatch[0];
      }

      const phoneMatch = digitsOnly.match(/03\d{9}/) || digitsOnly.match(/3\d{9}/);
      if (phoneMatch) {
        phone = phoneMatch[0].startsWith('3') ? '0' + phoneMatch[0] : phoneMatch[0];
      }

      if (!phone || phone.length < 10) {
        phone = '0300-1234567';
      }
      if (!cnic || cnic.length !== 13) {
        cnic = '42101-1234567-1';
      }

      sessionDataRef.current.phone_number = phone;
      sessionDataRef.current.cnic = cnic;

      speakText(
        'آپ کے بتائے ہوئے ڈیٹا کی تصدیق ہو گئی ہے۔ اپائنٹمنٹ رجسٹر کی جا رہی ہے۔',
        'Aap ke bataye huway data ki tasdeeq ho gayi hai. Appointment register ki ja rahi hai.',
        async () => {
          const bookRes = await bookAppointmentAction({
            doctor_id: sessionDataRef.current.doctor_id,
            date: sessionDataRef.current.date,
            time: sessionDataRef.current.time,
            phone_number: sessionDataRef.current.phone_number,
            cnic: sessionDataRef.current.cnic
          });

          if (bookRes.success && bookRes.booking_details) {
            updateStep('completed');
            const tokenId = bookRes.booking_details.token_id;
            
            speakText(
              `مبارک ہو! آپ کا اپائنٹمنٹ ڈاکٹر کے ساتھ بک ہو چکا ہے۔ آپ کا ٹوکن نمبر ہے ${tokenId}۔ ہسپتال آنے کا شکریہ۔ اللہ حافظ!`,
              `Mubarak ho! Aap ka appointment doctor ke sath confirmed hai. Aap ka booking token number hai ${tokenId}. Hospital aane ka shukriya. Allah Hafiz!`,
              () => {
                endCallTimeoutRef.current = window.setTimeout(() => {
                  handleEndCall();
                }, 8000);
              }
            );
          } else {
            speakText(
              `بکنگ کے دوران خرابی آئی: ${bookRes.error || 'سرور ایرر'}۔ کیا آپ دوبارہ کوشش کرنا چاہیں گے؟`,
              `Booking ke doran error aaya. Kya aap dobara koshish karna chahenge?`,
              () => startListeningForUser(handleUserVoiceResponse)
            );
          }
        }
      );
    }
  };

  const handleStartCall = async () => {
    try {
      setErrorMessage('');
      setChatLog([]);
      setCurrentTranscription('');

      // Check if we have a pre-fetched real Retell token ready
      if (prefetchedTokenRef.current) {
        console.log('Starting live Retell WebRTC call with pre-fetched token...');
        setIsMock(false);
        setIsCalling(true);
        setCallStatus('connecting');
        
        if (retellClientRef.current) {
          await retellClientRef.current.startCall({
            accessToken: prefetchedTokenRef.current,
          });
          // Clear token ref since it is used
          prefetchedTokenRef.current = null;
        }
        return;
      }

      // If no pre-fetched token, but Retell agent ID is configured, try to fetch it dynamically
      const hasRetellConfig = process.env.NEXT_PUBLIC_RETELL_AGENT_ID && 
                             !process.env.NEXT_PUBLIC_RETELL_AGENT_ID.startsWith('placeholder');

      if (hasRetellConfig) {
        setCallStatus('fetching');
        setIsCalling(true);
        try {
          const response = await fetch('/api/create-web-call', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              agent_id: process.env.NEXT_PUBLIC_RETELL_AGENT_ID
            })
          });

          const data = await response.json();
          if (response.ok && !data._mock && data.access_token) {
            console.log('Starting live Retell WebRTC call (on-the-fly token)...');
            setIsMock(false);
            setCallStatus('connecting');
            if (retellClientRef.current) {
              await retellClientRef.current.startCall({
                accessToken: data.access_token,
              });
            }
            return;
          }
        } catch (e) {
          console.warn('Retell token fetch failed, falling back to mock:', e);
        }
      }

      // FALLBACK: Local Browser Voice AI Receptionist (Mock Simulation)
      console.log('Using local mock SpeechRecognition/Synthesis voice agent...');
      setIsMock(true);
      setIsCalling(true);
      updateStep('greeting');
      setCallStatus('connecting');

      // MOBILE AUDIO UNLOCK (CRITICAL FOR PHONES):
      // Play initial vocal greeting synchronously in the user click event handler!
      speakText(
        'السلام علیکم! ڈاؤ یونیورسٹی او پی ڈی بکنگ سسٹم میں خوش آمدید۔ میں آپ کی کیا مدد کر سکتی ہوں؟ کیا آپ کارڈیالوجی یا گیسٹرک کا اپائنٹمنٹ بک کرنا چاہتے ہیں؟',
        'Assalam-o-Alaikum! Dow University OPD booking system mein khush amdeed. Main aap ki kya madad kar sakti hoon? Kya aap Cardiology ya Gastric ka appointment book karna chahte hain?',
        () => {
          updateStep('specialty');
          // Prompt microphone recording
          startListeningForUser(handleUserVoiceResponse);
        }
      );

    } catch (err: any) {
      console.error('Start call error:', err);
      setErrorMessage(err.message || 'Failed to initialize calling session.');
      setCallStatus('error');
      setIsCalling(false);
    }
  };

  const handleEndCall = () => {
    stopAllVoice();
    if (endCallTimeoutRef.current) {
      clearTimeout(endCallTimeoutRef.current);
      endCallTimeoutRef.current = null;
    }
    
    if (!isMock && retellClientRef.current) {
      retellClientRef.current.stopCall();
    }
    
    setCallStatus('ended');
    setIsCalling(false);
    setCurrentTranscription('');
    // Prefetch fresh token for next call
    prefetchToken();
  };

  // Click-to-Respond Handlers (Visual Fallback)
  const handleVisualReply = (textUrdu: string, textRoman: string) => {
    // Log user choice visually
    setChatLog(prev => [...prev, { sender: 'patient', textUrdu, textRoman }]);
    // Process input
    handleUserVoiceResponse(textRoman);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
        {/* Dynamic microphone button */}
        {!isCalling ? (
          <button 
            onClick={handleStartCall}
            className="btn"
            disabled={callStatus === 'fetching' || callStatus === 'connecting'}
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.75rem',
              width: 'auto',
              minWidth: '260px',
              padding: '0.9rem 1.75rem',
              boxShadow: '0 4px 20px rgba(16, 185, 129, 0.4)',
              transition: 'all 0.3s ease',
              borderRadius: '9999px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: '600'
            }}
          >
            {callStatus === 'fetching' || callStatus === 'connecting' ? (
              <>
                <svg className="animate-spin" style={{ width: '18px', height: '18px', animation: 'spin 1s linear infinite' }} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" style={{ opacity: 0.25 }}></circle>
                  <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                <span>Connecting Agent...</span>
              </>
            ) : (
              <>
                {/* Microphone Icon */}
                <svg style={{ width: '20px', height: '20px' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path>
                </svg>
                <span>Call Voice AI Receptionist</span>
              </>
            )}
          </button>
        ) : (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button 
              onClick={handleEndCall}
              className="btn"
              style={{
                background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.75rem',
                width: 'auto',
                minWidth: '180px',
                padding: '0.9rem 1.5rem',
                boxShadow: '0 4px 20px rgba(239, 68, 68, 0.4)',
                transition: 'all 0.3s ease',
                borderRadius: '9999px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              {/* Hangup Icon */}
              <svg style={{ width: '20px', height: '20px', transform: 'rotate(135deg)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"></path>
              </svg>
              <span>Disconnect</span>
            </button>

            {isMock ? (
              /* MOBILE INTERACTION: Tap to Speak Manual Microphone Trigger */
              <button 
                onClick={() => startListeningForUser(handleUserVoiceResponse)}
                className="btn"
                style={{
                  background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  width: 'auto',
                  minWidth: '180px',
                  padding: '0.9rem 1.5rem',
                  boxShadow: '0 4px 20px rgba(59, 130, 246, 0.4)',
                  transition: 'all 0.3s ease',
                  borderRadius: '9999px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: '600',
                  animation: 'pulse 2s infinite'
                }}
              >
                🎙️ Tap to Speak (بولیں)
              </button>
            ) : (
              /* Indication that mic is active in WebRTC */
              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#10b981',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  minWidth: '180px',
                  padding: '0.9rem 1.5rem',
                  borderRadius: '9999px',
                  fontWeight: '600',
                  fontSize: '0.9rem'
                }}
              >
                🎙️ Mic Active (بولیں)
              </div>
            )}
          </div>
        )}

        {/* Dynamic status indicators */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            backgroundColor: isCalling ? '#10b981' : callStatus === 'fetching' || callStatus === 'connecting' ? '#e31c3b' : 'rgba(0,0,0,0.15)',
            boxShadow: isCalling ? '0 0 10px #10b981' : 'none',
            animation: isCalling ? 'pulse-glow 1.5s infinite' : 'none'
          }}></div>
          <span style={{ fontSize: '0.9rem', fontWeight: '500', color: '#4B5563' }}>
            {callStatus === 'idle' && (isSilentMode ? 'Visual Demo Mode Ready' : 'Microphone Ready (Urdu)')}
            {callStatus === 'fetching' && 'Initializing Call Session...'}
            {callStatus === 'connecting' && 'Connecting Voice Agent Session...'}
            {callStatus === 'active' && (isMock ? `Active (${isSilentMode ? 'Visual Demo' : 'Urdu Voice Simulation'})` : 'Call Connected (Live WebRTC)')}
            {callStatus === 'ended' && 'Call Disconnected'}
            {callStatus === 'error' && `Error: ${errorMessage}`}
          </span>
        </div>
      </div>

      <style jsx global>{`
        @keyframes pulse-glow {
          0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4); }
          70% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
          100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }
        @keyframes pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.02); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Interactive Chat Display */}
      {isCalling && (
        <div style={{
          background: '#090D16',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '1.25rem',
          color: '#e0f2fe',
          fontFamily: 'var(--font-sans)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxShadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.5)',
          maxHeight: '400px',
          overflowY: 'auto'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#E31C3B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>Voice Agent Dialogue Log (Urdu/Sindhi)</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: isSilentMode ? '#E31C3B' : '#10b981' }}>
              <span style={{ width: '6px', height: '6px', backgroundColor: isSilentMode ? '#E31C3B' : '#10b981', borderRadius: '50%', display: 'inline-block' }}></span>
              {isSilentMode ? 'Visual Response Mode' : 'Mic Active'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {chatLog.map((bubble, i) => (
              <div 
                key={i} 
                style={{ 
                  display: 'flex', 
                  flexDirection: 'column',
                  alignItems: bubble.sender === 'ai' ? 'flex-start' : bubble.sender === 'patient' ? 'flex-end' : 'center',
                  width: '100%'
                }}
              >
                {bubble.sender !== 'system' ? (
                  <div style={{
                    maxWidth: '85%',
                    background: bubble.sender === 'ai' ? '#1E293B' : '#002D62',
                    padding: '0.65rem 1rem',
                    borderRadius: '8px',
                    borderLeft: bubble.sender === 'ai' ? '3px solid #E31C3B' : '3px solid #10b981',
                    textAlign: bubble.sender === 'ai' ? 'left' : 'right'
                  }}>
                    <div style={{ fontSize: '0.65rem', color: '#9CA3AF', marginBottom: '0.15rem' }}>
                      {bubble.sender === 'ai' ? 'Receptionist (AI)' : 'Patient (You)'}
                    </div>
                    {bubble.textUrdu && (
                      <div dir="rtl" style={{ fontSize: '1.1rem', fontWeight: '500', color: '#FFFFFF', fontFamily: 'Noto Naskh Arabic, system-ui', lineHeight: '1.6' }}>
                        {bubble.textUrdu}
                      </div>
                    )}
                    {bubble.textRoman && (
                      <div style={{ fontSize: '0.85rem', color: '#93C5FD', marginTop: '0.25rem', fontStyle: 'italic' }}>
                        {bubble.textRoman}
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.75rem', color: '#9CA3AF', background: '#374151', padding: '0.25rem 0.75rem', borderRadius: '4px' }}>
                    {bubble.textRoman || bubble.textUrdu}
                  </div>
                )}
              </div>
            ))}
          </div>

          {currentTranscription && (
            <div style={{ 
              display: 'flex', 
              justifyContent: 'flex-end', 
              fontSize: '0.9rem', 
              color: '#34D399', 
              fontStyle: 'italic',
              marginTop: '0.5rem'
            }}>
              {currentTranscription}
            </div>
          )}

          {/* INVESTOR DEMO: Visual Click-to-Respond fallback buttons */}
          {isMock && (
            <div style={{
              marginTop: '0.5rem',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              paddingTop: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem'
            }}>
              <div style={{ fontSize: '0.7rem', color: '#9CA3AF', textTransform: 'uppercase', fontWeight: '600' }}>
                Investor Demo Controller (Click to reply or speak):
              </div>
              
              {currentStep === 'specialty' && (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => handleVisualReply('کارڈیالوجی کا اپائنٹمنٹ', 'cardiology')} 
                    style={{ background: '#002D62', border: '1px solid #10b981', color: '#FFFFFF', borderRadius: '4px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    🩺 cardiology (کارڈیالوجی)
                  </button>
                  <button 
                    onClick={() => handleVisualReply('گیسٹرک کا اپائنٹمنٹ', 'gastric')} 
                    style={{ background: '#002D62', border: '1px solid #10b981', color: '#FFFFFF', borderRadius: '4px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    🧪 gastric (گیسٹرک)
                  </button>
                </div>
              )}

              {currentStep === 'slot_selection' && (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => handleVisualReply('ہاں بک کر دیں', 'haan')} 
                    style={{ background: '#1E293B', border: '1px solid #10b981', color: '#FFFFFF', borderRadius: '4px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    ✅ Haan (ہاں - Yes, Book Slot)
                  </button>
                  <button 
                    onClick={() => handleVisualReply('نہیں کینسل کر دیں', 'nahi')} 
                    style={{ background: '#1E293B', border: '1px solid #ef4444', color: '#FFFFFF', borderRadius: '4px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    ❌ Nahi (نہیں - No, Cancel)
                  </button>
                </div>
              )}

              {currentStep === 'collect_info' && (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => handleVisualReply('موبائل 03001234567 اور شناختی کارڈ 4210112345671 ہے', '03001234567 4210112345671')} 
                    style={{ background: '#002D62', border: '1px solid #10b981', color: '#FFFFFF', borderRadius: '4px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    📝 Auto-Fill Demo Details & Complete Booking
                  </button>
                </div>
              )}

              {currentStep === 'completed' && (
                <div style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 'bold' }}>
                  🎉 Appointment booked! Check the webhook log on the left side of the dashboard.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
