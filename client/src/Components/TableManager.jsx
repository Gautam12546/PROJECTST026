import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { useCookies } from 'react-cookie';
import { FaTrash } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { api, authConfig, SITE_URL } from '../api';
import { downloadQrSvgAsPng } from '../utils/qrDownload';
import { useSlowLoading } from '../utils/useSlowLoading';
import SlowLoadingNotice from './SlowLoadingNotice';

function TableManager({ setShowTableModal }) {
  const [cookies] = useCookies(['token']);
  const [tables, setTables] = useState([]);
  const [tableNumber, setTableNumber] = useState('');
  const [loadingTables, setLoadingTables] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const qrRefs = useRef({});
  const isSlow = useSlowLoading(loadingTables || saving, 5000);

  const fetchTables = () => {
    setLoadingTables(true);
    setErrorMessage('');
    api
      .get('/tables', authConfig(cookies.token))
      .then((response) => {
        setTables(response.data.data || []);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to load tables';
        setErrorMessage(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setLoadingTables(false);
      });
  };

  useEffect(() => {
    if (cookies.token) {
      fetchTables();
    }
  }, [cookies.token]);

  const handleAddTable = (event) => {
    event.preventDefault();
    if (saving) return;

    const trimmed = tableNumber.trim();
    if (!trimmed || trimmed.length > 10) {
      const msg = 'Table number must be between 1 and 10 characters';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setErrorMessage('');
    setSaving(true);
    api
      .post('/tables', { tableNumber: trimmed }, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setTables((prev) => [response.data.data, ...prev]);
        setTableNumber('');
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to add table';
        setErrorMessage(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  const handleDeleteTable = (table) => {
    if (deletingId) return;
    const confirmed = window.confirm(
      `Delete Table ${table.tableNumber}? Its printed QR code will stop working.`
    );
    if (!confirmed) return;

    setDeletingId(table._id);
    api
      .delete(`/tables/${table._id}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setTables((prev) => prev.filter((item) => item._id !== table._id));
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete table');
        console.log(err);
      })
      .finally(() => {
        setDeletingId(null);
      });
  };

  const handleDownload = (table) => {
    const container = qrRefs.current[table._id];
    const svg = container?.querySelector('svg');
    downloadQrSvgAsPng(svg, {
      filename: `table-${table.tableNumber}-qr.png`,
      label: `Table ${table.tableNumber}`,
    });
  };

  return (
    <div className="p-6 text-zinc-100">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-bold text-white">Table QR Codes</h2>
          <p className="text-xs text-zinc-400">Create and download per-table ordering QRs</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTableModal(false)}
          className="rounded-2xl border border-white/15 bg-[#101010] px-3.5 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          Close
        </button>
      </div>

      <form onSubmit={handleAddTable} className="flex flex-col sm:flex-row gap-2.5 mb-4">
        <input
          type="text"
          value={tableNumber}
          maxLength={10}
          onChange={(e) => setTableNumber(e.target.value)}
          placeholder="Table number (max 10 chars)"
          className="flex-1 rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-2xl bg-[#F9671F] px-5 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          {saving ? 'Adding...' : 'Add Table'}
        </button>
      </form>

      {errorMessage && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
        >
          {errorMessage}
        </p>
      )}

      <SlowLoadingNotice show={isSlow} className="mb-4" />

      {loadingTables ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-56 rounded-2xl bg-[#101010] border border-white/10 animate-pulse" />
          ))}
        </div>
      ) : tables.length === 0 ? (
        <p className="text-center text-zinc-400 text-sm py-8">No tables added yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {tables.map((table) => {
            const qrUrl = `${SITE_URL}/t/${table.token}`;
            return (
              <div
                key={table._id}
                className="rounded-2xl border border-white/10 bg-[#101010] p-4 flex flex-col items-center gap-3"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-base text-white">
                    Table {table.tableNumber}
                  </span>
                  <button
                    type="button"
                    disabled={deletingId === table._id}
                    onClick={() => handleDeleteTable(table)}
                    aria-label={`Delete Table ${table.tableNumber}`}
                    className="rounded-xl border border-white/10 p-1.5 text-red-300 hover:border-red-400/50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    <FaTrash size={14} />
                  </button>
                </div>

                <div
                  className="bg-white p-3 rounded-2xl"
                  ref={(el) => {
                    if (el) {
                      qrRefs.current[table._id] = el;
                    } else {
                      delete qrRefs.current[table._id];
                    }
                  }}
                >
                  <QRCode
                    size={150}
                    value={qrUrl}
                    fgColor="#000000"
                    bgColor="#FFFFFF"
                    viewBox="0 0 256 256"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleDownload(table)}
                  className="w-full rounded-2xl bg-[#F9671F] px-3 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  Download QR
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TableManager;
