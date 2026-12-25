import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ThreeRenderer } from '../../src/lib/memories/threeRenderer';

/** A renderer with one orb and no graphics card. */
function setup() {
	const orb = {
		bodyId: 7,
		focusProgress: 1,
		mediaTier: 'ghost',
		mediaTexture: null as THREE.Texture | null,
		material: { uniforms: { map: { value: null }, textureAspect: { value: 1 }, hasMap: { value: 0 } } }
	};
	const renderer = Object.assign(Object.create(ThreeRenderer.prototype), {
		orbs: [orb],
		placeholderTexture: new THREE.Texture(),
		activeVideo: null,
		centeredIndex: 7
	}) as Pick<ThreeRenderer, 'applyMediaBitmap' | 'showStill' | 'clearFocusVideo' | 'getOrbTier'> & {
		activeVideo: unknown;
	};
	return { orb, renderer, canvas: () => document.createElement('canvas') };
}

describe('closing a memory sphere', () => {
	it('frees the full-size picture when the still comes back', () => {
		const { orb, renderer, canvas } = setup();
		renderer.applyMediaBitmap(7, canvas(), 'focus', 1.5);
		const freed = vi.fn();
		orb.mediaTexture!.addEventListener('dispose', freed);

		renderer.showStill(7, canvas(), 1.5);

		expect(freed).toHaveBeenCalledOnce();
		expect(orb.mediaTier).toBe('mid');
		expect(orb.material.uniforms.hasMap.value).toBe(1);
	});

	it('replaces a video with its still, not with an empty sphere', () => {
		const { orb, renderer, canvas } = setup();
		const video = { pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn() };
		const texture = new THREE.Texture();
		renderer.activeVideo = { id: 7, video, texture };
		orb.mediaTier = 'focus';
		orb.mediaTexture = texture;

		renderer.showStill(7, canvas(), 1);

		expect(video.pause).toHaveBeenCalled();
		expect(renderer.activeVideo).toBeNull();
		expect(orb.mediaTier).toBe('mid');
		expect(orb.material.uniforms.hasMap.value).toBe(1);
	});

	it('marks an emptied video sphere as needing a picture', () => {
		const { orb, renderer } = setup();
		const video = { pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn() };
		renderer.activeVideo = { id: 7, video, texture: new THREE.Texture() };
		orb.mediaTier = 'focus';

		renderer.clearFocusVideo();

		expect(renderer.getOrbTier(7)).toBe('ghost');
	});
});
