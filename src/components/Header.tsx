interface HeaderProps {
  title: string;
}

export function Header({ title }: HeaderProps) {
  return (
    <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between">
      <h2 className="text-xl font-semibold text-slate-800">{title}</h2>
      <div className="text-sm font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
        MVP Local Mode
      </div>
    </header>
  );
}
