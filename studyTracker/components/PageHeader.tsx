import SessionControls from "./SessionControls";

export default function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {children}
      <SessionControls />
    </header>
  );
}
