import React from 'react';
import { Character } from '../types';

interface AvatarProps {
  character: Pick<Character, 'name' | 'avatar' | 'color'>;
  className?: string;
}

// Mostra a foto do personagem ou, sem foto, a inicial sobre a cor do token.
export const Avatar: React.FC<AvatarProps> = ({ character, className = '' }) => {
  if (character.avatar) {
    return <img src={character.avatar} alt={character.name} draggable={false} className={`object-cover ${className}`} />;
  }
  return (
    <div
      className={`flex items-center justify-center text-[#efe5d0]/90 [container-type:size] ${className}`}
      style={{ backgroundColor: character.color }}
      aria-label={character.name}
    >
      {/* Sem foto: a inicial em letra gótica, como nos tokens do mapa. */}
      <span className="font-['Grenze_Gotisch'] font-medium leading-none text-[58cqh]">{Array.from(character.name.trim())[0] || '?'}</span>
    </div>
  );
};
