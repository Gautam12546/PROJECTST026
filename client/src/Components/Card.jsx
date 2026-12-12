import React from 'react';
import { AiFillHome } from 'react-icons/ai';
import { Link } from 'react-router-dom';

const Card = ({ shopName, tableNumber }) => {
  return (
    <div className='flex justify-between h-16 w-full items-center border-b-2 border-slate-200 bg-orange-400'>
      <div className='flex items-center gap-3 mx-3'>
        <h1 className='text-3xl italic font-bold'>{shopName}</h1>
        {tableNumber && (
          <span className='px-2.5 py-0.5 bg-black text-white text-sm font-semibold rounded-full'>
            Table {tableNumber}
          </span>
        )}
      </div>
      <Link to='/' className='flex items-center justify-center h-full w-16 text-3xl m-1 text-black'>
        <AiFillHome />
      </Link>
    </div>
  );
};

export default Card;
