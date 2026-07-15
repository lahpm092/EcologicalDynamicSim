export function LowPolyBackdrop() {
  return (
    <svg
      className="low-poly-backdrop"
      viewBox="0 0 1440 960"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g className="low-poly-backdrop__facets">
        <path d="M0 0h360L128 226 0 142Z" />
        <path d="M360 0h382L558 236 128 226Z" />
        <path d="M742 0h388L958 198 558 236Z" />
        <path d="M1130 0h310v220l-482-22Z" />
        <path d="M0 142l128 84 92 282L0 414Z" />
        <path d="M128 226l430 10-132 322-206-50Z" />
        <path d="M558 236l400-38-96 356-436 4Z" />
        <path d="M958 198l482 22v298l-578 36Z" />
        <path d="M0 414l220 94 76 326L0 758Z" />
        <path d="M220 508l206 50 170 304-300-28Z" />
        <path d="M426 558l436-4-56 328-210-20Z" />
        <path d="M862 554l578-36v326l-634 38Z" />
        <path d="M0 758l296 76 68 126H0Z" />
        <path d="M296 834l300 28 50 98H364Z" />
        <path d="M596 862l210 20 162 78H646Z" />
        <path d="M806 882l634-38v116H968Z" />
      </g>
      <g className="low-poly-backdrop__lines">
        <path d="M128 226 558 236 958 198M220 508l206 50 436-4 578-36M296 834l300 28 210 20" />
        <path d="M360 0 128 226 220 508 296 834M742 0 558 236 426 558 596 862M1130 0 958 198 862 554 806 882" />
      </g>
    </svg>
  );
}
