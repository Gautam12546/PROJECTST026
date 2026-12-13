import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { useCookies } from 'react-cookie';
import jwtDecode from 'jwt-decode';
import { downloadQrSvgAsPng } from '../utils/qrDownload';

function Qr_code({ setShowModel1 }) {
  const [cookies] = useCookies(['token']);
  const [value, setValue] = useState('');
  const qrCodeRef = useRef();

  useEffect(() => {
    if (cookies.token) {
      const decodedToken = jwtDecode(cookies.token);
      setValue(decodedToken.data);
    }
  }, [cookies]);

  const handleDownload = () => {
    const svg = qrCodeRef.current?.querySelector('svg');
    downloadQrSvgAsPng(svg, { filename: 'qr-code.png' });
  };

  return (
    <div className="p-6 text-zinc-100 flex flex-col items-center gap-5">
      <div className="flex items-center justify-between w-full">
        <div>
          <h2 className="text-xl font-bold text-white">Shop Menu QR Code</h2>
          <p className="text-xs text-zinc-400">Customers scan this to browse your menu</p>
        </div>
        <button
          type="button"
          onClick={() => setShowModel1(false)}
          className="rounded-2xl border border-white/15 bg-[#101010] px-3.5 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          Close
        </button>
      </div>

      <div
        ref={qrCodeRef}
        className="bg-white p-4 rounded-2xl inline-flex items-center justify-center"
      >
        <QRCode
          size={240}
          value={value}
          fgColor="#000000"
          bgColor="#FFFFFF"
          viewBox="0 0 256 256"
        />
      </div>

      <button
        type="button"
        onClick={handleDownload}
        className="w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-base font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
      >
        Download QR PNG
      </button>
    </div>
  );
}

export default Qr_code;
