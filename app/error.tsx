"use client";

export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="cartao" style={{ gap: 12 }}>
      <h1 style={{ fontSize: 22 }}>Algo deu errado</h1>
      <p style={{ margin: 0 }}>
        O sistema não conseguiu carregar esta tela. Tente de novo; se continuar, mande um print desta mensagem.
      </p>
      {error.digest && <p className="sub" style={{ margin: 0 }}>Código: {error.digest}</p>}
      <button type="button" className="botao" onClick={reset}>Tentar de novo</button>
    </div>
  );
}
