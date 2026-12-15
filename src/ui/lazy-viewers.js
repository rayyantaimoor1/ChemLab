/**
 * lazy-viewers.js - the molecular viewers load after the lab is drawn
 * (BUILD_PHASE_2.md stage 2.8.2).
 *
 * The 2D reaction animations and the 3D ball-and-stick viewer bring about
 * half a megabyte of data with them (animations.json, molecules3d.json).
 * Nobody opens either in the first second, so the first screen should not
 * wait for them: they are fetched straight after the first paint, and
 * mounted as soon as they arrive. Everything is bundled with the app -
 * "fetched" here means read from the app's own files, never the network.
 *
 * Until the 3D data has arrived, molecule3DFor() answers null, so a
 * properties card opened in that instant simply has no "View in 3D" button
 * until the next redraw, which onLoaded triggers.
 */

let getMolecule3D = () => null;
let loading = null;

/** The 3D structure of a chemical, or null (also while still loading). */
export function molecule3DFor(chemicalId) {
  return getMolecule3D(chemicalId);
}

/**
 * Loads and mounts both viewers, once.
 *
 * @param {object}   options
 * @param {object}   options.molecular    the arguments mountMolecularView takes
 * @param {object}   options.molecular3d  the arguments mountMolecular3DView takes
 * @param {Function} options.onLoaded     called once both are mounted (a redraw)
 */
export function loadViewers({ molecular, molecular3d, onLoaded }) {
  if (!loading) {
    loading = Promise.all([import('./molecular.js'), import('./molecular3d.js')]).then(([twoD, threeD]) => {
      twoD.mountMolecularView(molecular);
      threeD.mountMolecular3DView(molecular3d);
      getMolecule3D = threeD.getMolecule3D;
      onLoaded?.();
    });
  }
  return loading;
}

export default { loadViewers, molecule3DFor };
