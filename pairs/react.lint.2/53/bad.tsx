import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const onResize = () => {};
    window.addEventListener('resize', onResize);
  }, []);
  return <div />;
}
