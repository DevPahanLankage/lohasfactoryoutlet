export function Icon({
  name,
  ...props
}: {
  name: "search" | "bag" | "arrow" | "menu" | "close" | "chat" | "person";
} & React.SVGProps<SVGSVGElement>) {
  const paths = {
    search: "m20 20-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
    bag: "M5 7h14l1 14H4L5 7 M9 8V6a3 3 0 0 1 6 0v2",
    arrow: "M4 12h16 m-6-6 6 6-6 6",
    menu: "M3 6h18 M3 12h18 M3 18h18",
    close: "m6 6 12 12 M6 18 18 6",
    chat: "M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5 M8 8q1 6 7 7",
    person: "M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0 M4 22v-2a8 8 0 0 1 16 0v2",
  };
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
