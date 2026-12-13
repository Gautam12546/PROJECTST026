import React, { useCallback, useEffect, useRef, useState } from 'react';
import QrReader from 'react-qr-reader';

function QrScannerModal({ onClose, onScanResult }) {
  const containerRef = useRef(null);
  const [cameraError, setCameraError] = useState('');

  const stopCameraTracks = useCallback(() => {
    const videoEl = containerRef.current?.querySelector('video');
    const stream = videoEl?.srcObject;
    if (stream && typeof stream.getTracks === 'function') {
      stream.getTracks().forEach((track) => track.stop());
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopCameraTracks();
    onClose();
  }, [onClose, stopCameraTracks]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stopCameraTracks();
    };
  }, [handleClose, stopCameraTracks]);

  const handleScan = (result) => {
    if (result) {
      stopCameraTracks();
      onScanResult(result);
    }
  };

  const handleError = (err) => {
    console.error(err);
    setCameraError('Unable to access camera. Check browser permissions and try again.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="QR Code Scanner"
      onClick={handleClose}
    >
      <div
        ref={containerRef}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-[#1B1C1E] border border-white/10 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Scan Table QR</h2>
            <p className="text-xs text-zinc-400">Point your camera at a Restro QR code</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl border border-white/15 bg-[#101010] px-3 py-1.5 text-sm font-semibold text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            Close
          </button>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#101010]">
          <QrReader
            delay={300}
            onError={handleError}
            onScan={handleScan}
            facingMode="environment"
            style={{ width: '100%' }}
          />
        </div>

        {cameraError && (
          <p
            role="alert"
            className="mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
          >
            {cameraError}
          </p>
        )}
      </div>
    </div>
  );
}

export default QrScannerModal;
