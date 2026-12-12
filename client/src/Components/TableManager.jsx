import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { useCookies } from 'react-cookie';
import { FaTrash } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { api, authConfig, SITE_URL } from '../api';
import { downloadQrSvgAsPng } from '../utils/qrDownload';

function TableManager({ setShowTableModal }) {
  const [cookies] = useCookies(['token']);
  const [tables, setTables] = useState([]);
  const [tableNumber, setTableNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const qrRefs = useRef({});

  const fetchTables = () => {
    api
      .get('/tables', authConfig(cookies.token))
      .then((response) => {
        setTables(response.data.data || []);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to load tables');
        console.log(err);
      });
  };

  useEffect(() => {
    if (cookies.token) {
      fetchTables();
    }
  }, [cookies.token]);

  const handleAddTable = (event) => {
    event.preventDefault();
    const trimmed = tableNumber.trim();
    if (!trimmed || trimmed.length > 10) {
      toast.error('Table number must be between 1 and 10 characters');
      return;
    }

    setLoading(true);
    api
      .post('/tables', { tableNumber: trimmed }, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setTables((prev) => [response.data.data, ...prev]);
        setTableNumber('');
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to add table');
        console.log(err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const handleDeleteTable = (table) => {
    const confirmed = window.confirm(
      `Delete Table ${table.tableNumber}? Its printed QR code will stop working.`
    );
    if (!confirmed) return;

    api
      .delete(`/tables/${table._id}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setTables((prev) => prev.filter((item) => item._id !== table._id));
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete table');
        console.log(err);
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
    <div className='bg-white rounded-xl p-4 mx-auto w-[92%] max-h-[85vh] overflow-y-auto shadow-lg'>
      <div className='flex items-center justify-between mb-4'>
        <h2 className='text-xl font-bold text-black'>Table QR Codes</h2>
        <button
          type='button'
          onClick={() => setShowTableModal(false)}
          className='px-3 py-1 bg-orange-500 text-white rounded-md font-semibold'
        >
          Back
        </button>
      </div>

      <form onSubmit={handleAddTable} className='flex gap-2 mb-4'>
        <input
          type='text'
          value={tableNumber}
          maxLength={10}
          onChange={(e) => setTableNumber(e.target.value)}
          placeholder='Table number (max 10 chars)'
          className='flex-1 border-2 border-gray-300 rounded-lg px-3 py-2 text-black focus:outline-none'
        />
        <button
          type='submit'
          disabled={loading}
          className='px-4 py-2 bg-orange-500 text-white rounded-lg font-semibold disabled:opacity-50'
        >
          Add
        </button>
      </form>

      {tables.length === 0 ? (
        <p className='text-center text-gray-500 py-6'>No tables added yet.</p>
      ) : (
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
          {tables.map((table) => {
            const qrUrl = `${SITE_URL}/t/${table.token}`;
            return (
              <div
                key={table._id}
                className='border rounded-lg p-3 flex flex-col items-center gap-2 bg-gray-50'
              >
                <div className='flex items-center justify-between w-full'>
                  <span className='font-bold text-lg text-black'>
                    Table {table.tableNumber}
                  </span>
                  <button
                    type='button'
                    onClick={() => handleDeleteTable(table)}
                    aria-label={`Delete Table ${table.tableNumber}`}
                    className='text-red-600 hover:text-red-800 p-1'
                  >
                    <FaTrash />
                  </button>
                </div>

                <div
                  className='bg-white p-2 rounded'
                  ref={(el) => {
                    if (el) {
                      qrRefs.current[table._id] = el;
                    } else {
                      delete qrRefs.current[table._id];
                    }
                  }}
                >
                  <QRCode size={160} value={qrUrl} viewBox='0 0 256 256' />
                </div>

                <button
                  type='button'
                  onClick={() => handleDownload(table)}
                  className='w-full py-1.5 px-3 bg-orange-500 text-white rounded-md font-semibold'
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
