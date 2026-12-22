export const size = (kind: 'small' | 'large') => {
  switch (kind) {
    case 'small':
      return 1;
    case 'large':
      return 2;
  }
};
