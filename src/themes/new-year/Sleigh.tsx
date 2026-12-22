// The whole group flies behind the foreground trees, with the harness
// attached to both teams even as their legs move.
export default function Sleigh() {
  return (
    <g className="ny-flight">
      <g className="ny-bob" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          <g id="ny-deer">
            <g fill="none" stroke="#593933" strokeWidth="3">
              <path className="ny-hoof" d="M-8 2l-5 7 -9 3M6 2l5 7 7 -2" />
              <path className="ny-hoof ny-hoof-back" d="M-7 3l-2 6 -8 7M7 3l3 7 8 1" />
            </g>
            <path fill="#945235" d="M-12 -2l-7 -6q-1 7 6 9C-10 9 7 7 10 2L16 -10q12 1 10 -6l-7 -1q-1 -6 -8 -3l-6 -3q0 5 5 6L4 -5Q-8 -8 -12 -2Z" />
            <path d="M13 -20q-8 -6 -5 -13M10 -25l-7 -4M14 -21l2 -10M16 -26l4 -3" stroke="#593933" strokeWidth="1.8" fill="none" />
            <path d="M8 -13l6 3" stroke="#e93939" strokeWidth="3"/>
            <circle cx="18" cy="-17" r="1.2" fill="#272732" />
            <circle cx="26" cy="-15" r="2.4" fill="#ef4444" />
            <circle cx="12" cy="-9" r="2.3" fill="#ffe799" />
          </g>
        </defs>
        <path d="M-28 0Q14 19 48 -10Q81 3 110 -18" fill="none" stroke="#b17b36" strokeWidth="1.8" />
        <use href="#ny-deer" x="38" y="-1" />
        <use href="#ny-deer" x="100" y="-9" />
        <path d="M-93 1Q-101 -13 -85 -24L-88 -32L-75 -29L-79 -23Q-60 -16 -62 1Z" fill="#97602e"/>
        <path d="M-70 0Q-71 -21 -58 -20L-39 -10L-28 -12V1" fill="#d82f38"/>
        <circle cx="-54" cy="-23" r="9" fill="#ffcca1" />
        <path d="M-62 -23Q-54 -15 -44 -22L-43 -11Q-62 -9 -62 -23" fill="#fff" />
        <path d="M-64 -25L-45 -28Q-52 -45 -75 -29Z" fill="#e63239"/>
        <path d="M-64 -25L-45 -28" stroke="#fff" strokeWidth="4"/>
        <circle cx="-75" cy="-29" r="3.5" fill="white" />
        <path d="M-99 -7Q-85 0 -65 -3T-29 -3L-20 -9Q-21 14 -41 14H-77Q-88 14 -99 -7Z" fill="#bd2336" stroke="#ffd471" strokeWidth="2.5" />
        <path d="M-97 20H-29Q-17 20 -14 11M-80 14v6M-43 14v6" fill="none" stroke="#f7bf53" strokeWidth="3" />
        {[-115,-129,-146,-167].map((x,i) => <path key={x} d="M0 -5 1 -1 5 0 1 1 0 5 -1 1 -5 0 -1 -1Z" transform={`translate(${x} ${i % 2 ? 4 : 14})`} fill="#fff8d4" />)}
      </g>
    </g>
  );
}
