// Each spark follows a ballistic arc. The moving dash is the luminous tail.
const sparks = Array.from({ length: 30 }, (_, i) => {
  const angle = i * Math.PI * 2 / 30;
  const speed = i % 2 ? 82 : 54;
  const x = Math.cos(angle) * speed;
  const y = Math.sin(angle) * speed;
  return `M0 0 Q${x / 2} ${y / 2} ${x} ${y + 24}`;
});

export default function Fireworks() {
  return (
    <div className="ny-fireworks">
      {['#ffb42e', '#16cfbd', '#ff6574', '#ffd161', '#37c8e7'].map((color, i) => (
        <svg key={color} viewBox="-105 -105 210 225" style={{
          color, left: [22, 74, 49, 81, 17][i] + '%', top: [36, 30, 20, 51, 56][i] + '%',
          animationDelay: (i * 0.31) + 's',
        }}>
          {sparks.map((d, j) => (
            <path key={d} d={d} pathLength="100" stroke={j % 3 ? 'currentColor' : '#fff6bc'}
              strokeWidth={j % 2 ? 2.2 : 3} strokeLinecap="round" fill="none" />
          ))}
        </svg>
      ))}
    </div>
  );
}
