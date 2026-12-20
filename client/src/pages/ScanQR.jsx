import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, CameraOff, Upload } from 'lucide-react'
import { PageHeader } from '@components/ui/kit'
import { parseTableQrTarget } from '@features/qr/scanUrl'
import { useSEO } from '@utils/seo'

async function decodeImageData(imageData) {
  const { default: jsQR } = await import('jsqr')
  const hit = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' })
  return hit?.data || null
}

export default function ScanQR() {
  useSEO({ title: 'Scan table QR | Restro' })
  const navigate = useNavigate()
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(0)
  const activeRef = useRef(false)
  const [status, setStatus] = useState('starting')
  const [error, setError] = useState('')

  const stopCamera = useCallback(() => {
    activeRef.current = false
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const handleDecoded = useCallback(
    (raw) => {
      const target = parseTableQrTarget(raw)
      if (!target) {
        setError('This QR code is not a valid Restro table code.')
        return false
      }
      stopCamera()
      navigate(target.path)
      return true
    },
    [navigate, stopCamera],
  )

  useEffect(() => {
    let mounted = true
    activeRef.current = true

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (mounted) {
          setStatus('unavailable')
          setError('Camera scanning is unavailable here. Upload a photo of the QR code below.')
        }
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (!mounted || !activeRef.current) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        if (!mounted || !activeRef.current) return
        setStatus('scanning')

        const detector = typeof window.BarcodeDetector === 'function'
          ? new window.BarcodeDetector({ formats: ['qr_code'] })
          : null

        let lastScan = 0
        const scanFrame = async (ts) => {
          if (!mounted || !activeRef.current) return
          if (ts - lastScan >= 180 && video.readyState >= 2 && video.videoWidth > 0) {
            lastScan = ts
            try {
              let raw = null
              if (detector) {
                const codes = await detector.detect(video)
                raw = codes?.[0]?.rawValue || null
              } else {
                const canvas = canvasRef.current
                if (canvas) {
                  canvas.width = video.videoWidth
                  canvas.height = video.videoHeight
                  const ctx = canvas.getContext('2d', { willReadFrequently: true })
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
                  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
                  raw = await decodeImageData(img)
                }
              }
              if (raw && handleDecoded(raw)) return
            } catch {
              // Ignore single-frame decode failures and keep scanning.
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame)
        }
        rafRef.current = requestAnimationFrame(scanFrame)
      } catch {
        if (mounted) {
          setStatus('unavailable')
          setError('Could not access camera. Allow camera permission or upload a QR photo below.')
        }
      }
    }

    start()
    return () => {
      mounted = false
      stopCamera()
    }
  }, [handleDecoded, stopCamera])

  const onUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close?.()
      let raw = null
      if (typeof window.BarcodeDetector === 'function') {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        const codes = await detector.detect(canvas)
        raw = codes?.[0]?.rawValue || null
      }
      if (!raw) {
        raw = await decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height))
      }
      if (!raw) return setError('No QR code found in that image.')
      handleDecoded(raw)
    } catch {
      setError('Could not read that image. Try another photo.')
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 md:px-8 py-12 pb-28">
      <PageHeader title="Scan table QR" text="Point your camera at the QR code on your table to open the menu." />

      <div className="panel p-5 space-y-5">
        <div className="relative overflow-hidden rounded-2xl bg-restro-bg-elevated border border-restro-border aspect-[4/3] grid place-items-center">
          <video ref={videoRef} playsInline muted className={`w-full h-full object-cover ${status === 'scanning' ? '' : 'hidden'}`} />
          <canvas ref={canvasRef} className="hidden" />
          {status !== 'scanning' && (
            <div className="text-center p-6 text-restro-text-secondary space-y-2">
              {status === 'starting' ? <Camera className="w-8 h-8 mx-auto text-restro-gold" aria-hidden="true" /> : <CameraOff className="w-8 h-8 mx-auto text-restro-text-muted" aria-hidden="true" />}
              <p className="text-sm">{status === 'starting' ? 'Starting camera…' : 'Camera inactive'}</p>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-restro-error">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-restro-border">
          <label className="btn-secondary btn-sm cursor-pointer">
            <Upload size={15} aria-hidden="true" />
            Upload QR photo
            <input type="file" accept="image/*" className="sr-only" onChange={onUpload} />
          </label>
          {status === 'scanning' && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => { stopCamera(); setStatus('stopped') }}>
              Stop camera
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
