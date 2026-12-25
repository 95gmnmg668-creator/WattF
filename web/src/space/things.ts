import type * as THREE from 'three';
import type { Info, Spot } from './bodies.ts';

export interface Place { at: THREE.Vector3; label: HTMLElement }
export interface Thing extends Info { group: THREE.Group; ball: THREE.Mesh; look: THREE.ShaderMaterial; /** Its own place; for a while it can stand somewhere else. */ home: THREE.Vector3; rings?: THREE.ShaderMaterial; pole: THREE.Vector3; scale: number; pixels: number; label: HTMLElement; wide: number; marks: Place[] }
/** What you are looking at. */
export type Focus = Pick<Thing, 'group' | 'size' | 'near' | 'rings' | 'pixels' | 'marks'> & { id: Spot };
export interface Companion { mesh: THREE.Mesh; of: Thing; label: HTMLElement; wide: number }
/** Around what you look at: at which angle and from how far. */
export interface View { turn: number; high: number; far: number }
/** Where something is on the screen, and whether it is in front of you. */
export interface Dot { x: number; y: number; front: boolean }
