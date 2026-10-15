import type { Persona } from './types';
import { denverTechWorker } from './personas/denverTechWorker';
import { genZMangaFitness } from './personas/genZMangaFitness';

export const PERSONAS: Persona[] = [denverTechWorker, genZMangaFitness];

export function getPersona(id: string): Persona {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
}

export type { Persona, PersonaItem } from './types';
export { SimulationEmitter } from './emitter';
