import { BsArrowLeft } from 'react-icons/bs';
import { Link } from 'react-router-dom';

function BackButton({ destination = '/', setShowModel, onClose }) {
  const handleClose = () => {
    if (onClose) onClose();
    if (setShowModel) setShowModel(false);
  };

  if (!destination) {
    return (
      <button
        type="button"
        onClick={handleClose}
        aria-label="Close"
        className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-[#101010] p-2.5 text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
      >
        <BsArrowLeft className="text-lg" />
      </button>
    );
  }

  return (
    <Link
      to={destination}
      onClick={handleClose}
      aria-label="Back"
      className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-[#101010] p-2.5 text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
    >
      <BsArrowLeft className="text-lg" />
    </Link>
  );
}

export default BackButton;
