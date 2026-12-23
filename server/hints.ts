import { kids } from './hints/kids.ts';
import { teens } from './hints/teens.ts';
import { adults } from './hints/adults.ts';

export type Tier = 'kids' | 'teens' | 'adults';
export const decks: Record<Tier, readonly string[]> = { kids, teens, adults };
export const tierFor = (age: number): Tier => (age < 13 ? 'kids' : age < 18 ? 'teens' : 'adults');

/** Колода одной комнаты: не повторяется, пока набор не кончится. */
export class HintDeck {
  private left: Partial<Record<Tier, string[]>> = {};
  private random: () => number;
  constructor(random: () => number) { this.random = random; }

  draw(youngest: number): string {
    const tier = tierFor(youngest);
    let pool = this.left[tier];
    if (!pool?.length) pool = this.left[tier] = [...decks[tier]];
    return pool.splice(Math.floor(this.random() * pool.length), 1)[0]!;
  }
}
