/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './index.tsx', './App.tsx', './components/**/*.{ts,tsx}', './hub/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Identidade Penumbra: IM Fell no texto, Grenze Gotisch nos nomes, Alegreya em botões, abas e números.
      fontFamily: {
        sans: ['"IM Fell English"', 'Georgia', 'serif'],
        rpg: ['"IM Fell English"', 'Georgia', 'serif'],
        nome: ['"Grenze Gotisch"', 'Georgia', 'serif'],
        ui: ['"Alegreya SC"', 'Georgia', 'serif'],
        num: ['Alegreya', 'Georgia', 'serif'],
      },
      // A IM Fell tem olho pequeno: os tamanhos menores sobem um pouco para continuar legíveis.
      fontSize: {
        xs: ['0.875rem', { lineHeight: '1.25rem' }],
        sm: ['0.97rem', { lineHeight: '1.4rem' }],
      },
      // Marrom apagado (sem avermelhado) e dourado fosco, de latão envelhecido.
      colors: {
        fantasy: {
          900: '#13110e',
          800: '#1a1714',
          700: '#332c24',
          600: '#4d4337',
          500: '#6b5f4e',
          accent: '#b09a6a',
          accentHover: '#c6b07e',
          danger: '#6e2a22',
        },
        white: '#efe7d7',
        gray: {
          100: '#ece4d4', 200: '#ddd4c4', 300: '#c9bfae', 400: '#ab9f8b', 500: '#968a78',
          600: '#6f6556', 700: '#4d4337', 800: '#2a241d', 900: '#1a1714',
        },
        zinc: {
          300: '#c9bfae', 700: '#332c24', 800: '#2a241d',
        },
      },
      animation: {
        // Janelas e avisos: entram rápido e assentam (meio segundo parecia arrastado).
        'fade-in': 'fadeIn 0.22s cubic-bezier(0.22, 1, 0.36, 1) both',
        // Sobreposições (confirmação, "soltar aqui"): só aparecem, sem deslizar.
        'fade-quick': 'fadeQuick 0.15s ease-out both',
        // Token arrastado da lista para o mapa: cresce um pouco ao sair da lista.
        'token-in': 'tokenIn 0.16s cubic-bezier(0.22, 1, 0.36, 1) both',
        'menu-in': 'menuIn 0.14s ease-out',
        shake: 'shake 0.05s linear infinite',
        pop: 'pop 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
      },
      keyframes: {
        menuIn: {
          '0%': { opacity: '0', transform: 'translateY(-4px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeQuick: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        tokenIn: { '0%': { opacity: '0', transform: 'scale(0.85)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
        shake: {
          '0%': { transform: 'translate(1px, 1px) rotate(0deg)' },
          '10%': { transform: 'translate(-1px, -2px) rotate(-1deg)' },
          '20%': { transform: 'translate(-3px, 0px) rotate(1deg)' },
          '30%': { transform: 'translate(3px, 2px) rotate(0deg)' },
          '40%': { transform: 'translate(1px, -1px) rotate(1deg)' },
          '50%': { transform: 'translate(-1px, 2px) rotate(-1deg)' },
          '60%': { transform: 'translate(-3px, 1px) rotate(0deg)' },
          '70%': { transform: 'translate(3px, 1px) rotate(-1deg)' },
          '80%': { transform: 'translate(-1px, -1px) rotate(1deg)' },
          '90%': { transform: 'translate(1px, 2px) rotate(0deg)' },
          '100%': { transform: 'translate(1px, -2px) rotate(-1deg)' },
        },
        pop: {
          '0%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.3)' },
          '100%': { transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [
    // "phone:" = celular em pé OU deitado (deitado passa de 640px de largura, mas tem pouca altura).
    // Variante de plugin: entra depois de sm/md/lg no CSS, então ganha deles.
    ({ addVariant }) => addVariant('phone', '@media (max-width: 639px), (max-height: 520px)'),
  ],
};
