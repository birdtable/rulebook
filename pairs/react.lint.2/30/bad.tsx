import { forwardRef } from 'react';

export const Field = forwardRef<HTMLInputElement>((props, ref) => <input {...props} ref={ref} />);
