import { memo } from 'react';

// Negative delays populate the entire sky on the first frame.
export default memo(function Snow() {
  return (
    <div className="ny-snow">
      {Array.from({ length: 55 }, (_, i) => {
        const size = 2 + (i * 7 % 4);
        return <i key={i} style={{
          left: (i * 61.804 % 100) + '%',
          width: size, height: size,
          opacity: 0.35 + (i % 5) * 0.12,
          animationDuration: (22 - size * 2 + i % 3) + 's',
          animationDelay: -(i * 7.393 % 21) + 's',
        }} />;
      })}
    </div>
  );
});
