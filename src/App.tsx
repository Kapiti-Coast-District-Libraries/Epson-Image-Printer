/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { supabase } from "./supabase";
import { currentLibrary } from "./library";
import { usesNetworkPrinter, networkPrinterStatus, printOverNetwork } from "./networkPrinter";
import { useState, useRef, useEffect, ChangeEvent } from 'react';
import { Upload, Printer, Settings, Image as ImageIcon, Trash2, RefreshCw, ZoomIn, Contrast, Cpu, AlertCircle, CheckCircle2, Grid, Languages, CloudSun, History, Route, Puzzle, Search, Palette } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { generateSudokuImage } from './utils/sudokuPrinter';
import { generateMaoriWordImage } from './utils/maoriPrinter';
import { generateWeatherImage } from './utils/weatherPrinter';
import { generateHistoryImage } from './utils/historyPrinter';
import { generateMazeImage } from './utils/mazePrinter';
import { generateCrosswordImage, prewarmCrossword } from './utils/crosswordPrinter';
import { generateWordSearchImage } from './utils/wordsearchPrinter';
import { generateColouringImage } from './utils/colouringPrinter';

// --- Constants ---
/** Fixed for the life of the page: set by ?library= in the kiosk's URL. */
const LIBRARY = currentLibrary();
/** This kiosk's printer may be on the network cable (via the Pi's print bridge) rather than USB. */
const NETWORK_PRINTER = usesNetworkPrinter(LIBRARY);

/** Longest the kiosk may stay "busy" (ignoring buttons) before it unlocks itself. */
const BUSY_LIMIT_MS = 20000;
/** Longest the printer gets to accept a job before we report a problem. */
const PRINTER_TIMEOUT_MS = 15000;

const PRINTER_WIDTHS = {
  '58mm': 384, // Standard 58mm printer dot width
  '80mm': 576, // Standard 80mm printer dot width
};

export default function App() {
  const [image, setImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [printerWidth, setPrinterWidth] = useState<'58mm' | '80mm'>('80mm');
  const [contrast, setContrast] = useState(1.6);
  const [isProcessing, setIsProcessing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  // Track currently selected print category
  const activePrintTypeRef = useRef<string>('Uploaded Image');

  // Cooldown tracker to prevent rapid spamming / holding down keys
  const isCooldownRef = useRef(false);

  // USB State
  const [usbDevice, setUsbDevice] = useState<any | null>(null);
  const [usbStatus, setUsbStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [usbError, setUsbError] = useState<string | null>(null);
  // Latest device for event handlers and async print code (state can be stale there).
  const usbDeviceRef = useRef<any | null>(null);
  useEffect(() => { usbDeviceRef.current = usbDevice; }, [usbDevice]);
  // Network printer's address while the Pi's print bridge can see it (network-printer kiosks only).
  const [netPrinter, setNetPrinter] = useState<string | null>(null);
  const usbConnected = usbStatus === 'connected';
  const printerReady = usbConnected || netPrinter !== null;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- Auto Connect Helper ---
  /** Reconnects to a printer this browser has already been given permission for. Returns it, or null. */
  const autoConnectUsb = async (): Promise<any | null> => {
    try {
      if (!(navigator as any).usb) return null;
      const devices = await (navigator as any).usb.getDevices();

      if (devices.length > 0) {
        const device = devices[0];

        if (!device.opened) await device.open();
        if (device.configuration === null) {
          await device.selectConfiguration(1);
        }

        await device.claimInterface(0);

        usbDeviceRef.current = device;
        setUsbDevice(device);
        setUsbStatus('connected');
        setUsbError(null);
        return device;
      }
    } catch (err: any) {
      console.error("Auto connect failed:", err);
    }
    return null;
  };

  // --- WebUSB Integration ---
  const connectUsb = async () => {
    setUsbStatus('connecting');
    setUsbError(null);
    try {
      const device = await (navigator as any).usb.requestDevice({ filters: [] });
      await device.open();
      await device.selectConfiguration(1);
      await device.claimInterface(0);
      setUsbDevice(device);
      setUsbStatus('connected');
    } catch (err: any) {
      console.error('USB Connection Error:', err);
      setUsbStatus('error');
      setUsbError(err instanceof Error ? err.message : String(err));
    }
  };

  const disconnectUsb = async () => {
    if (usbDevice) {
      await usbDevice.close();
      setUsbDevice(null);
      setUsbStatus('disconnected');
    }
  };

  useEffect(() => {
    window.focus();
    autoConnectUsb();
  }, []);

  // Keep an eye on a network printer (switched off, cable out, back again).
  useEffect(() => {
    if (!NETWORK_PRINTER) return;
    let alive = true;
    const check = async () => {
      const printer = await networkPrinterStatus();
      if (alive) setNetPrinter(printer);
    };
    check();
    const timer = setInterval(check, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  // Printer switched on / plugged back in later, or unplugged: follow it without a page reload.
  useEffect(() => {
    const usb = (navigator as any).usb;
    if (!usb) return;
    const onConnect = () => { autoConnectUsb(); };
    const onDisconnect = (e: any) => {
      if (e.device === usbDeviceRef.current) {
        usbDeviceRef.current = null;
        setUsbDevice(null);
        setUsbStatus('disconnected');
      }
    };
    usb.addEventListener('connect', onConnect);
    usb.addEventListener('disconnect', onDisconnect);
    return () => {
      usb.removeEventListener('connect', onConnect);
      usb.removeEventListener('disconnect', onDisconnect);
    };
  }, []);

  // Build the day's crossword in the background (at start-up and soon after each
  // midnight) so pressing the button prints straight away, even on the Pi.
  useEffect(() => {
    const warm = () => {
      try { prewarmCrossword(); } catch (err) { console.error('Crossword prewarm failed:', err); }
    };
    const startup = setTimeout(warm, 3000);
    const hourly = setInterval(warm, 15 * 60 * 1000);
    return () => { clearTimeout(startup); clearInterval(hourly); };
  }, []);

  // Safety net: whatever happens, the buttons never stay locked for more than BUSY_LIMIT_MS.
  // (Online sources give up after 8s and the printer after 15s, so a normal print is long done by then.)
  useEffect(() => {
    if (!isProcessing) return;
    const watchdog = setTimeout(() => {
      console.warn(`Still busy after ${BUSY_LIMIT_MS / 1000}s: unlocking the buttons.`);
      setIsProcessing(false);
      setUsbError('That took too long, so it was cancelled. Please press the button again.');
    }, BUSY_LIMIT_MS);
    return () => clearTimeout(watchdog);
  }, [isProcessing]);

  // --- Print Generation Triggers ---
  const handleGenerateMaoriWord = async () => {
    activePrintTypeRef.current = 'Kupu o te Rā';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const maoriDataUrl = await generateMaoriWordImage();
      setImage(null);
      setTimeout(() => {
        setImage(maoriDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Māori Word of the Day:", err);
      setUsbError("Māori Word error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateWeather = async () => {
    activePrintTypeRef.current = 'Weather';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const weatherDataUrl = await generateWeatherImage(LIBRARY.lat, LIBRARY.lon, LIBRARY.name);
      setImage(null);
      setTimeout(() => {
        setImage(weatherDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Weather forecast:", err);
      setUsbError("Weather error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateSudoku = async () => {
    activePrintTypeRef.current = 'Sudoku';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const sudokuDataUrl = await generateSudokuImage();
      setImage(null);
      setTimeout(() => {
        setImage(sudokuDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Sudoku:", err);
      setUsbError("Sudoku error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateHistory = async () => {
    activePrintTypeRef.current = 'On This Day';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const historyDataUrl = await generateHistoryImage();
      setImage(null);
      setTimeout(() => {
        setImage(historyDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to fetch History:", err);
      setUsbError("History error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateMaze = async () => {
    activePrintTypeRef.current = 'Maze';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const mazeDataUrl = await generateMazeImage();
      setImage(null);
      setTimeout(() => {
        setImage(mazeDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Maze:", err);
      setUsbError("Maze error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateCrossword = async () => {
    activePrintTypeRef.current = 'Crossword';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const crosswordDataUrl = await generateCrosswordImage();
      setImage(null);
      setTimeout(() => {
        setImage(crosswordDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Crossword:", err);
      setUsbError("Crossword error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateWordSearch = async () => {
    activePrintTypeRef.current = 'Word Search';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const wordSearchDataUrl = await generateWordSearchImage();
      setImage(null);
      setTimeout(() => {
        setImage(wordSearchDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Word Search:", err);
      setUsbError("Word Search error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  const handleGenerateColouring = async () => {
    activePrintTypeRef.current = 'Colouring';
    setFileName(null);
    setUsbError(null);
    setIsProcessing(true);
    try {
      const colouringDataUrl = await generateColouringImage();
      setImage(null);
      setTimeout(() => {
        setImage(colouringDataUrl);
      }, 20);
    } catch (err: any) {
      console.error("Failed to generate Colouring page:", err);
      setUsbError("Colouring page error: " + (err instanceof Error ? err.message : "Unknown error"));
      setIsProcessing(false);
    }
  };

  // --- Global Keyboard Listener ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.repeat || isCooldownRef.current || isProcessing) return;

      // Key 1 (NumLock ON/OFF support)
      const isKeyOne =
        e.key === '1' ||
        e.key === 'End' ||
        e.code === 'Numpad1' ||
        e.code === 'Digit1' ||
        e.keyCode === 49 ||
        e.keyCode === 97;

      // Key 2 (NumLock ON/OFF support)
      const isKeyTwo =
        e.key === '2' ||
        e.key === 'ArrowDown' ||
        e.key === 'Down' ||
        e.code === 'Numpad2' ||
        e.code === 'Digit2' ||
        e.keyCode === 50 ||
        e.keyCode === 98;

      // Key 3 (NumLock ON/OFF support)
      const isKeyThree =
        e.key === '3' ||
        e.key === 'PageDown' ||
        e.code === 'Numpad3' ||
        e.code === 'Digit3' ||
        e.keyCode === 51 ||
        e.keyCode === 99;

      // Key 4 (NumLock ON/OFF support)
      const isKeyFour =
        e.key === '4' ||
        e.key === 'ArrowLeft' ||
        e.key === 'Left' ||
        e.code === 'Numpad4' ||
        e.code === 'Digit4' ||
        e.keyCode === 52 ||
        e.keyCode === 100;

      // Key 5 (NumLock ON/OFF support - mapped to 'Clear'/'Begin'/12)
      const isKeyFive =
        e.key === '5' ||
        e.key === 'Clear' ||
        e.key === 'Begin' ||
        e.code === 'Numpad5' ||
        e.code === 'Digit5' ||
        e.keyCode === 53 ||
        e.keyCode === 101 ||
        e.keyCode === 12;

      // Key 6 (NumLock ON/OFF support)
      const isKeySix =
        e.key === '6' ||
        e.key === 'ArrowRight' ||
        e.key === 'Right' ||
        e.code === 'Numpad6' ||
        e.code === 'Digit6' ||
        e.keyCode === 54 ||
        e.keyCode === 102;

      // Key 7 (NumLock ON/OFF support)
      const isKeySeven =
        e.key === '7' ||
        e.key === 'Home' ||
        e.code === 'Numpad7' ||
        e.code === 'Digit7' ||
        e.keyCode === 55 ||
        e.keyCode === 103;

      // Key 9 (NumLock ON/OFF support)
      const isKeyNine =
        e.key === '9' ||
        e.key === 'PageUp' ||
        e.code === 'Numpad9' ||
        e.code === 'Digit9' ||
        e.keyCode === 57 ||
        e.keyCode === 105;

      const startCooldown = () => {
        isCooldownRef.current = true;
        setTimeout(() => {
          isCooldownRef.current = false;
        }, 2000);
      };

      if (isKeyOne) {
        e.preventDefault();
        startCooldown();
        handleGenerateMaoriWord();
      } else if (isKeyTwo) {
        e.preventDefault();
        startCooldown();
        handleGenerateWeather();
      } else if (isKeyThree) {
        e.preventDefault();
        startCooldown();
        handleGenerateSudoku();
      } else if (isKeyFour) {
        e.preventDefault();
        startCooldown();
        handleGenerateHistory();
      } else if (isKeyFive) {
        e.preventDefault();
        startCooldown();
        handleGenerateMaze();
      } else if (isKeySix) {
        e.preventDefault();
        startCooldown();
        handleGenerateCrossword();
      } else if (isKeySeven) {
        e.preventDefault();
        startCooldown();
        handleGenerateWordSearch();
      } else if (isKeyNine) {
        e.preventDefault();
        startCooldown();
        handleGenerateColouring();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [printerWidth, image, isProcessing]);

  // --- ESC/POS Encoding ---
  const getEscPosData = (canvas: HTMLCanvasElement): Uint8Array => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return new Uint8Array();

    const width = canvas.width;
    const height = canvas.height;
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    const widthInBytes = Math.ceil(width / 8);

    const pixelData = new Uint8Array(widthInBytes * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const gray = data[i];
        if (gray < 128) {
          const byteIdx = y * widthInBytes + Math.floor(x / 8);
          const bitIdx = 7 - (x % 8);
          pixelData[byteIdx] |= (1 << bitIdx);
        }
      }
    }

    // Send the raster in bands: many printers cap the height of a single
    // GS v 0 image, and long receipts (e.g. the crossword) exceed it.
    const BAND_ROWS = 256;
    const parts: Uint8Array[] = [new Uint8Array([0x1B, 0x40])];
    for (let startRow = 0; startRow < height; startRow += BAND_ROWS) {
      const rows = Math.min(BAND_ROWS, height - startRow);
      parts.push(new Uint8Array([
        0x1D, 0x76, 0x30, 0,
        widthInBytes % 256, Math.floor(widthInBytes / 256),
        rows % 256, Math.floor(rows / 256)
      ]));
      parts.push(pixelData.subarray(startRow * widthInBytes, (startRow + rows) * widthInBytes));
    }
    parts.push(new Uint8Array([0x0A, 0x0A, 0x0A, 0x1D, 0x56, 0x41, 0x03]));

    const combined = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      combined.set(part, offset);
      offset += part.length;
    }
    return combined;
  };

  // --- Thermal Optimise Pre-processing ---
  function _boxBlur(g: Float32Array, w: number, h: number, radius: number) {
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, count = 0;
        for (let kx = -radius; kx <= radius; kx++) {
          const nx = x + kx;
          if (nx >= 0 && nx < w) { sum += g[y * w + nx]; count++; }
        }
        tmp[y * w + x] = sum / count;
      }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, count = 0;
        for (let ky = -radius; ky <= radius; ky++) {
          const ny = y + ky;
          if (ny >= 0 && ny < h) { sum += tmp[ny * w + x]; count++; }
        }
        out[y * w + x] = sum / count;
      }
    }
    return out;
  }

  function applyThermalOptimise(g: Float32Array, w: number, h: number, contrastFactor: number) {
    const n = w * h;
    const invGamma = 1 / 1.4;
    for (let i = 0; i < n; i++) {
      g[i] = 255 * Math.pow(g[i] / 255, invGamma);
    }
    for (let i = 0; i < n; i++) {
      g[i] = Math.max(0, Math.min(255, 128 + (g[i] - 128) * contrastFactor));
    }
    const blurred = _boxBlur(g, w, h, 2);
    const amount = 1.5;
    for (let i = 0; i < n; i++) {
      g[i] = Math.max(0, Math.min(255, g[i] + amount * (g[i] - blurred[i])));
    }
  }

  function ditherAtkinson(g: Float32Array, w: number, h: number, t: number) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const old = g[idx];
        const nw = old < t ? 0 : 255;
        g[idx] = nw;
        const err = (old - nw) / 8;
        if (x + 1 < w) g[idx + 1] += err;
        if (x + 2 < w) g[idx + 2] += err;
        if (y + 1 < h && x > 0) g[idx + w - 1] += err;
        if (y + 1 < h) g[idx + w] += err;
        if (y + 1 < h && x + 1 < w) g[idx + w + 1] += err;
        if (y + 2 < h) g[idx + w * 2] += err;
      }
    }
  }

  const handleDirectPrint = async () => {
    if (!canvasRef.current) return;
    // Try to (re)connect if the printer wasn't there at start-up or was power-cycled.
    const device = usbDeviceRef.current ?? await autoConnectUsb();
    if (!device && !NETWORK_PRINTER) {
      setUsbError('Printer not connected. Check it is switched on and plugged in.');
      return;
    }

    try {
      if (device) {
        if (!device.opened) {
          await device.open();
          if (device.configuration === null) await device.selectConfiguration(1);
          await device.claimInterface(0);
        }

        const data = getEscPosData(canvasRef.current);
        const endpoint = device.configuration?.interfaces[0].alternate.endpoints.find((e: any) => e.direction === 'out');
        if (!endpoint) throw new Error('No output endpoint found');

        // A stalled printer (paper out, lid open) must not lock the buttons forever.
        await Promise.race([
          device.transferOut(endpoint.endpointNumber, data),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Printer did not respond. Check paper and lid.')), PRINTER_TIMEOUT_MS)),
        ]);
      } else {
        // No USB printer: send it to the network printer through the Pi's print bridge.
        try {
          setNetPrinter(await printOverNetwork(getEscPosData(canvasRef.current)));
        } catch (err) {
          setNetPrinter(null);
          throw err;
        }
      }
      setUsbError(null);

      // Log print type permanently (in the background, so a slow network can't hold up the kiosk)
      const printType = activePrintTypeRef.current;
      Promise.resolve(supabase.from('print_logs').insert([{ print_type: printType, library: LIBRARY.id }]))
        .then(({ error: logError }) => { if (logError) console.error("Admin Log Error:", logError); })
        .catch((e) => console.error("Admin Log Error:", e));
      
    } catch (err: any) {
      console.error('Print Error:', err);
      setUsbError('Print failed: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  // --- Image Processing ---
  /** Prepares the image for the thermal printer; prints it unless only refreshing the preview. */
  const processImage = async (imgSrc: string, print = true) => {
    setIsProcessing(true);
    try {
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = async () => {
          try {
            const canvas = canvasRef.current;
            if (!canvas) throw new Error("Canvas not available");
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas context not available");

            const targetWidth = PRINTER_WIDTHS[printerWidth];
            const scale = targetWidth / img.width;
            const targetHeight = Math.floor(img.height * scale);

            canvas.width = targetWidth;
            canvas.height = targetHeight;
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

            const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
            const data = imageData.data;
            const w = targetWidth;
            const h = targetHeight;
            const gray = new Float32Array(w * h);

            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                gray[y * w + x] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              }
            }

            // Line art with small text prints sharper as a plain threshold.
            const isLineArt = activePrintTypeRef.current === 'Crossword' || activePrintTypeRef.current === 'Word Search' || activePrintTypeRef.current === 'Colouring';
            if (!isLineArt) {
              applyThermalOptimise(gray, w, h, contrast);
              ditherAtkinson(gray, w, h, 128);
            }

            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                const v = gray[y * w + x] < 128 ? 0 : 255;
                data[i] = data[i + 1] = data[i + 2] = v;
                data[i + 3] = 255;
              }
            }

            ctx.putImageData(imageData, 0, 0);
            setProcessedImage(canvas.toDataURL("image/png"));

            if (print) await handleDirectPrint();
            resolve();
          } catch (err) { reject(err); }
        };
        img.onerror = () => reject(new Error("Image failed to load"));
        img.src = imgSrc;
      });

      if (print && fileName) {
        try {
          await supabase.storage.from("uploads").remove([fileName]);
        } catch (e) {
          console.warn("Storage cleanup notice:", e);
        } finally {
          setFileName(null);
        }
      }

    } catch (err: any) {
      console.error("Processing error:", err);
      setUsbError("Processing failed: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setIsProcessing(false);
      isProcessingRef.current = false;
      if (print) printFinished(imgSrc);
    }
  };

  // --- Photos sent from phones ---
  // Photos wait their turn: one prints at a time, and a photo never cuts into another print.
  const photoQueueRef = useRef<string[]>([]);
  const seenPhotoIdsRef = useRef<Set<string>>(new Set());
  const currentPhotoRef = useRef<string | null>(null);
  const isProcessingRef = useRef(false);
  useEffect(() => {
    isProcessingRef.current = isProcessing;
    if (!isProcessing) setTimeout(nextPhoto, 300); // a button print ended (or failed): photos' turn
  }, [isProcessing]);

  const nextPhoto = () => {
    if (currentPhotoRef.current || isProcessingRef.current) return; // busy: tried again when done
    const url = photoQueueRef.current.shift();
    if (!url) return;
    currentPhotoRef.current = url;
    activePrintTypeRef.current = 'Uploaded Image';
    setImage(url);
    setFileName(url.split("/").pop() ?? null);
    // Never let one stuck photo (e.g. an image that won't load) hold up the rest.
    setTimeout(() => {
      if (currentPhotoRef.current === url) {
        currentPhotoRef.current = null;
        nextPhoto();
      }
    }, 3 * 60 * 1000);
  };

  /** Called when any print finishes: frees the queue and starts the next photo. */
  const printFinished = (imgSrc: string) => {
    if (currentPhotoRef.current === imgSrc) currentPhotoRef.current = null;
    setTimeout(nextPhoto, 300);
  };

  const queuePhoto = (row: any) => {
    if (!row?.id || !row.image_url || row.printed || row.library !== LIBRARY.id) return;
    if (seenPhotoIdsRef.current.has(row.id)) return; // heard it already (live and in a catch-up)
    seenPhotoIdsRef.current.add(row.id);
    photoQueueRef.current.push(row.image_url);
    // Taken off the shared queue straight away, so it's never printed twice.
    Promise.resolve(supabase.from("print_queue").delete().eq("id", row.id))
      .then(({ error }) => { if (error) console.error("Queue delete error:", error); })
      .catch((e) => console.error("Queue delete error:", e));
    nextPhoto();
  };

  useEffect(() => {
    // Photos sent while the kiosk wasn't listening (starting up, its scheduled restart, a
    // network blip) are still waiting in the queue: print them. The database only shows
    // photos from the last 10 minutes, so an old one never turns up out of the blue.
    const catchUp = async () => {
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from("print_queue")
        .select("id, image_url, library, printed")
        .eq("library", LIBRARY.id)
        .eq("printed", false)
        .gt("created_at", since)
        .order("created_at", { ascending: true });
      if (error) { console.error("Catch-up error:", error); return; }
      for (const row of data ?? []) queuePhoto(row);
    };

    const subscription = supabase
      .channel(`print_queue_listener_${LIBRARY.id}`)
      // Only photos sent to this library: each kiosk has its own queue.
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "print_queue", filter: `library=eq.${LIBRARY.id}` },
        (payload) => queuePhoto(payload.new)
      )
      // Runs when first connected and again after any reconnect.
      .subscribe((status) => { if (status === "SUBSCRIBED") catchUp(); });

    return () => { supabase.removeChannel(subscription); };
  }, []);

  // A new job prints; changing width or contrast only refreshes the preview (no surprise reprint).
  useEffect(() => {
    if (image) processImage(image);
  }, [image]);
  const firstSettingsRun = useRef(true);
  useEffect(() => {
    if (firstSettingsRun.current) { firstSettingsRun.current = false; return; }
    if (image) processImage(image, false);
  }, [printerWidth, contrast]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      activePrintTypeRef.current = 'Uploaded Image';
      setFileName(null);
      const reader = new FileReader();
      reader.onload = (event) => setImage(event.target?.result as string);
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0E10] text-[#FFFFFF] font-sans selection:bg-[#FF4444] selection:text-white">
      <header className="border-b border-white/5 px-6 py-4 flex items-center justify-between bg-[#131417] sticky top-0 z-50 backdrop-blur-md bg-opacity-80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#FF4444] rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(255,68,68,0.4)]">
            <Printer className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Thermal Print Studio</h1>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <p className="text-[9px] uppercase tracking-[0.2em] text-[#8E9299] font-mono">{LIBRARY.name} Library</p>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-3 flex-wrap">
          <AnimatePresence mode="wait">
            {!usbConnected && netPrinter ? (
              <motion.div
                key="network"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-500 text-[10px] font-mono uppercase tracking-widest"
              >
                <CheckCircle2 className="w-3 h-3" />
                Network Printer Connected
              </motion.div>
            ) : usbConnected ? (
              <motion.div
                key="usb"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-500 text-[10px] font-mono uppercase tracking-widest"
              >
                <CheckCircle2 className="w-3 h-3" />
                {usbDevice?.productName || 'USB Printer Connected'}
                <div className="flex items-center gap-2 ml-2 border-l border-emerald-500/20 pl-2">
                  <button onClick={disconnectUsb} className="hover:text-white transition-colors">Disconnect</button>
                  <button onClick={connectUsb} className="text-emerald-500/50 hover:text-white transition-colors" title="Force Reconnect"><RefreshCw className="w-3 h-3" /></button>
                </div>
              </motion.div>
            ) : (
              <motion.button
                key="connect"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                onClick={connectUsb}
                className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all text-[10px] font-mono uppercase tracking-widest text-[#8E9299] hover:text-white"
              >
                <Cpu className="w-4 h-4" />
                Connect USB Printer
              </motion.button>
            )}
          </AnimatePresence>

          <button
            onClick={handleGenerateMaoriWord}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Languages className="w-4 h-4 text-[#FF4444]" />
            Kupu o te Rā
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">1</kbd>
          </button>

          <button
            onClick={handleGenerateWeather}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <CloudSun className="w-4 h-4 text-[#FF4444]" />
            Weather
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">2</kbd>
          </button>

          <button
            onClick={handleGenerateSudoku}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Grid className="w-4 h-4 text-[#FF4444]" />
            Sudoku
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">3</kbd>
          </button>

          <button
            onClick={handleGenerateHistory}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <History className="w-4 h-4 text-[#FF4444]" />
            On This Day
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">4</kbd>
          </button>

          <button
            onClick={handleGenerateMaze}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Route className="w-4 h-4 text-[#FF4444]" />
            Maze
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">5</kbd>
          </button>

          <button
            onClick={handleGenerateCrossword}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Puzzle className="w-4 h-4 text-[#FF4444]" />
            Crossword
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">6</kbd>
          </button>

          <button
            onClick={handleGenerateWordSearch}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Search className="w-4 h-4 text-[#FF4444]" />
            Word Search
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">7</kbd>
          </button>

          <button
            onClick={handleGenerateColouring}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all text-xs font-mono uppercase tracking-wider text-white"
          >
            <Palette className="w-4 h-4 text-[#FF4444]" />
            Colouring
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-white/10 rounded text-[#8E9299]">9</kbd>
          </button>
          
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-5 py-2 bg-[#FF4444] hover:bg-[#FF5555] rounded-full transition-all text-sm font-bold shadow-[0_0_20px_rgba(255,68,68,0.2)]"
          >
            <Upload className="w-4 h-4" />
            Upload
          </button>
          <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-[#131417] border border-white/5 rounded-3xl p-6 space-y-8 shadow-2xl">
            <div className="flex items-center gap-2 text-[#8E9299]">
              <Settings className="w-4 h-4" />
              <h2 className="text-[10px] uppercase tracking-[0.2em] font-mono">Engine Calibration</h2>
            </div>

            <div className="space-y-6">
              <div className="space-y-3">
                <label className="text-[10px] text-[#8E9299] uppercase tracking-widest font-mono">Paper Standard</label>
                <div className="grid grid-cols-2 gap-3">
                  {(['58mm', '80mm'] as const).map((width) => (
                    <button
                      key={width}
                      onClick={() => setPrinterWidth(width)}
                      className={`py-3 rounded-xl border transition-all text-xs font-bold tracking-widest ${
                        printerWidth === width 
                          ? 'bg-[#FF4444] border-[#FF4444] text-white shadow-[0_0_15px_rgba(255,68,68,0.3)]' 
                          : 'bg-white/5 border-white/10 text-[#8E9299] hover:border-white/20'
                      }`}
                    >
                      {width}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] text-[#8E9299] uppercase tracking-widest font-mono flex items-center gap-2">
                    <Contrast className="w-3 h-3" /> Contrast Gain
                  </label>
                  <span className="text-[10px] font-mono text-[#FF4444] bg-[#FF4444]/10 px-2 py-0.5 rounded">{contrast.toFixed(1)}x</span>
                </div>
                <input 
                  type="range" min="0.5" max="3" step="0.1" value={contrast} 
                  onChange={(e) => setContrast(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer accent-[#FF4444]"
                />
              </div>
            </div>

            <div className="pt-6 border-t border-white/5 space-y-4">
              {printerReady ? (
                <button
                  onClick={handleDirectPrint}
                  disabled={!processedImage}
                  className="w-full py-5 bg-[#FF4444] hover:bg-[#FF5555] disabled:opacity-50 text-white rounded-2xl font-black text-sm tracking-[0.2em] flex flex-col items-center justify-center gap-1 transition-all shadow-[0_10px_30px_rgba(255,68,68,0.4)] active:scale-[0.98]"
                >
                  <div className="flex items-center gap-2">
                    <Cpu className="w-5 h-5" />
                    {usbConnected ? 'DIRECT USB PRINT' : 'NETWORK PRINT'}
                  </div>
                  <span className="text-[8px] opacity-60 font-mono uppercase tracking-widest">Hardware Direct Output</span>
                </button>
              ) : (
                <div className="p-4 bg-white/5 border border-white/10 rounded-2xl flex items-start gap-3">
                  <Cpu className="w-5 h-5 text-[#8E9299] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-[#8E9299] uppercase tracking-wider">Hardware Link Required</p>
                    <p className="text-[9px] text-[#4A4B50] leading-relaxed">
                      Connect your USB thermal printer to enable direct hardware communication and high-fidelity printing.
                    </p>
                  </div>
                </div>
              )}
              
              {usbError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-2 text-red-500 text-[9px] font-mono uppercase">
                  <AlertCircle className="w-3 h-3" />
                  {usbError}
                </div>
              )}
            </div>
          </section>

          {image && (
            <section className="bg-[#131417] border border-white/5 rounded-3xl p-5 group">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[9px] uppercase tracking-[0.2em] text-[#8E9299] font-mono">Source Buffer</span>
                <button onClick={() => setImage(null)} className="text-[#8E9299] hover:text-[#FF4444] transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="relative rounded-xl overflow-hidden">
                <img src={image} className="w-full opacity-40 grayscale group-hover:opacity-60 transition-opacity" alt="Original" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#131417] to-transparent"></div>
              </div>
            </section>
          )}
        </aside>

        <div className="lg:col-span-8">
          <div className="bg-[#080809] border border-white/5 rounded-[2.5rem] min-h-[700px] flex flex-col items-center justify-center p-12 relative overflow-hidden shadow-inner">
            <div className="absolute inset-0 opacity-[0.05] pointer-events-none" 
                 style={{ backgroundImage: 'linear-gradient(#FFFFFF 1px, transparent 1px), linear-gradient(90deg, #FFFFFF 1px, transparent 1px)', backgroundSize: '40px 40px' }}></div>
            
            <AnimatePresence mode="wait">
              {!image ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.1 }}
                  className="text-center space-y-6 relative z-10"
                >
                  <div className="w-24 h-24 bg-white/5 border border-dashed border-white/10 rounded-[2rem] flex items-center justify-center mx-auto mb-8">
                    <ImageIcon className="w-10 h-10 text-white/10" />
                  </div>
                  <h3 className="text-2xl font-bold text-white/80 tracking-tight">Awaiting Input</h3>
                  <p className="text-xs text-[#8E9299] max-w-sm mx-auto leading-relaxed uppercase tracking-widest font-mono">
                    Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">1</kbd> Kupu, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">2</kbd> Weather, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">3</kbd> Sudoku, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">4</kbd> On This Day, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">5</kbd> Maze, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">6</kbd> Crossword, <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">7</kbd> Word Search, or <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-white">9</kbd> Colouring.
                  </p>
                </motion.div>
              ) : (
                <motion.div 
                  initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
                  className="relative"
                >
                  <div 
                    className="bg-white shadow-[0_40px_100px_rgba(0,0,0,0.8)] transition-all duration-700 ease-out overflow-hidden"
                    style={{ 
                      width: printerWidth === '58mm' ? '320px' : '440px',
                      minHeight: '500px'
                    }}
                  >
                    <div className="h-6 w-full bg-gradient-to-b from-black/10 to-transparent"></div>
                    <div className="p-6 flex flex-col items-center">
                      {isProcessing ? (
                        <div className="py-32 flex flex-col items-center gap-6">
                          <RefreshCw className="w-10 h-10 text-black/10 animate-spin" />
                          <span className="text-[9px] font-mono text-black/30 uppercase tracking-[0.4em]">Compiling Bits...</span>
                        </div>
                      ) : (
                        processedImage && (
                          <motion.img 
                            initial={{ opacity: 0, filter: 'blur(10px)' }}
                            animate={{ opacity: 1, filter: 'blur(0px)' }}
                            src={processedImage} 
                            className="w-full h-auto pixelated"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        )
                      )}
                    </div>
                    <div className="h-6 w-full flex overflow-hidden">
                      {Array.from({ length: 24 }).map((_, i) => (
                        <div key={i} className="flex-1 h-full bg-white rotate-45 translate-y-3 border-t border-l border-black/5"></div>
                      ))}
                    </div>
                  </div>
                  <div className="absolute -top-12 left-0 flex items-center gap-3">
                    <span className="px-3 py-1 bg-[#FF4444] text-white text-[8px] font-black uppercase tracking-widest rounded-full shadow-lg shadow-[#FF4444]/20">Hardware Preview</span>
                    <span className="text-[8px] text-[#8E9299] font-mono uppercase tracking-[0.2em]">{printerWidth} Virtual Paper</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          
          <div className="mt-8 flex items-center justify-between px-6">
            <div className="flex items-center gap-8">
              <div className="flex items-center gap-3">
                <div className={`w-2 h-2 rounded-full ${printerReady ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.6)]' : 'bg-white/10'}`}></div>
                <span className="text-[9px] font-mono text-[#8E9299] uppercase tracking-[0.2em]">
                  {NETWORK_PRINTER && !usbConnected
                    ? `Network Link: ${netPrinter ? 'connected' : 'printer not found'}`
                    : `USB Link: ${usbStatus}`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <ZoomIn className="w-3.5 h-3.5 text-[#8E9299]" />
                <span className="text-[9px] font-mono text-[#8E9299] uppercase tracking-[0.2em]">Dither: Atkinson</span>
              </div>
            </div>
            <p className="text-[9px] font-mono text-[#8E9299] uppercase tracking-[0.2em]">
              Resolution: {printerWidth === '58mm' ? '384' : '576'} Dots
            </p>
          </div>
        </div>
      </main>

      <canvas ref={canvasRef} className="hidden" />

      <footer className="mt-20 border-t border-white/5 p-10 text-center">
        <p className="text-[9px] font-mono text-[#3A3B40] uppercase tracking-[0.5em]">
          Hardware-Direct Thermal Engine // 2026 Edition
        </p>
      </footer>

      <style>{`
        .pixelated {
          image-rendering: -moz-crisp-edges;
          image-rendering: -webkit-crisp-edges;
          image-rendering: pixelated;
          image-rendering: crisp-edges;
        }
        input[type="range"]::-webkit-slider-thumb {
          appearance: none;
          width: 16px;
          height: 16px;
          background: #FF4444;
          border-radius: 50%;
          cursor: pointer;
          box-shadow: 0 0 10px rgba(255,68,68,0.5);
          border: 2px solid #0D0E10;
        }
      `}</style>
    </div>
  );
}
