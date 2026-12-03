import React from 'react';

/**
 * Soldado Bombeiro "Chamas" — mascote do assistente.
 * Desenho vetorial próprio, sem dependência de imagem externa.
 */
export default function MascoteAvatar({ size = 48, pensando = false, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Soldado Bombeiro Chamas"
    >
      <defs>
        <linearGradient id="mascote-helmet" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f6b93b" />
          <stop offset="100%" stopColor="#d98324" />
        </linearGradient>
        <linearGradient id="mascote-uniforme" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e3a5f" />
          <stop offset="100%" stopColor="#132741" />
        </linearGradient>
      </defs>

      {/* capacete */}
      <path d="M10 30a22 22 0 0 1 44 0v3H10z" fill="url(#mascote-helmet)" />
      <path d="M8 32h48a2 2 0 0 1 0 4H8a2 2 0 0 1 0-4z" fill="#b56a17" />
      <path d="M30 8h4v8h-4z" fill="#d98324" />

      {/* rosto */}
      <rect x="17" y="36" width="30" height="16" rx="7" fill="#f3c99b" />
      {/* olhos */}
      <circle cx="26" cy="43" r="1.9" fill="#243b53" />
      <circle cx="38" cy="43" r="1.9" fill="#243b53" />
      {pensando && (
        <>
          <circle cx="26" cy="43" r="3" fill="none" stroke="#243b53" strokeWidth="0.8" opacity="0.5" />
          <circle cx="38" cy="43" r="3" fill="none" stroke="#243b53" strokeWidth="0.8" opacity="0.5" />
        </>
      )}
      {/* bigode */}
      <path d="M24 48c2.6-1.8 5-1.8 8 0 3-1.8 5.4-1.8 8 0-2.4 2.6-5.2 2.6-8 1.2-2.8 1.4-5.6 1.4-8-1.2z" fill="#4a3623" />

      {/* uniforme */}
      <path d="M12 60c0-6 9-9 20-9s20 3 20 9z" fill="url(#mascote-uniforme)" />
      <path d="M27 51h10l-2 9h-6z" fill="#f3c99b" opacity="0.25" />

      {/* chama do brasão */}
      <path
        d="M32 53c1.6 2 2.6 3.2 2.6 4.6a2.6 2.6 0 1 1-5.2 0c0-1.4 1-2.6 2.6-4.6z"
        fill="#ff773c"
      />
    </svg>
  );
}