/** 첫 화면 풍경: 들판을 지나는 길과 들를 곳들 */
export function Scene() {
  return (
    <svg className="scene" viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <path className="hill" fill="#c3d3b5" d="M0 640C120 575 230 590 340 632S590 560 800 612V900H0Z" />
      <path className="hill" fill="#94b184" d="M0 722C150 650 300 690 430 722S680 668 800 700V900H0Z" />
      <path className="hill" fill="#648b59" d="M0 800C190 742 330 792 480 800S700 770 800 782V900H0Z" />
      <path className="trail" pathLength={1} fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" d="M250 900C300 850 470 850 452 806S290 770 318 726 560 706 580 664 596 632 622 600" />
      <g fill="#c77a1f" stroke="#fff" strokeWidth="6"><circle className="spot" cx="452" cy="806" r="14" /><circle className="spot" cx="318" cy="726" r="12" /><circle className="spot" cx="622" cy="600" r="10" /></g>
    </svg>
  )
}
