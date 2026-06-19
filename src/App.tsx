function App() {
  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <section className="mx-auto max-w-5xl rounded-2xl bg-white p-8 shadow-sm">
        <p className="mb-2 text-sm font-medium text-blue-600">
          Auto Blog Writer
        </p>

        <h1 className="text-3xl font-bold text-slate-900">
          블로그 글 자동 작성 프로그램
        </h1>

        <p className="mt-4 text-slate-600">
          키워드, 거래처 정보, 작성 기준을 입력하면 AI 원고를 생성하고
          관리하는 내부 업무용 프로그램입니다.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">키워드 입력</h2>
            <p className="mt-2 text-sm text-slate-500">
              메인 키워드와 보조 키워드를 관리합니다.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">AI 원고 생성</h2>
            <p className="mt-2 text-sm text-slate-500">
              프롬프트 기준에 맞춰 초안을 생성합니다.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">검수 및 저장</h2>
            <p className="mt-2 text-sm text-slate-500">
              금칙어, 글자 수, 키워드 횟수를 확인합니다.
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}

export default App