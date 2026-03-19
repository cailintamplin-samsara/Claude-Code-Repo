import * as THREE from 'three';

const PRESETS = {
  '3point': {
    name: '3-Point Lighting',
    lights: [
      { id: 'key', label: 'Key Light', type: 'directional', color: '#ffffff', intensity: 2.5, position: [5, 5, 5], enabled: true },
      { id: 'fill', label: 'Fill Light', type: 'directional', color: '#8ec8f2', intensity: 1.0, position: [-4, 3, 2], enabled: true },
      { id: 'back', label: 'Back Light', type: 'directional', color: '#fff5e6', intensity: 1.8, position: [0, 4, -5], enabled: true },
    ],
  },
  fresnel: {
    name: 'Fresnel Lighting',
    lights: [
      { id: 'rim1', label: 'Rim Light 1', type: 'directional', color: '#66ccff', intensity: 3.0, position: [-5, 2, -3], enabled: true },
      { id: 'rim2', label: 'Rim Light 2', type: 'directional', color: '#ff66cc', intensity: 2.5, position: [5, 2, -3], enabled: true },
      { id: 'front', label: 'Front Fill', type: 'directional', color: '#333333', intensity: 0.5, position: [0, 0, 5], enabled: true },
    ],
  },
  spot: {
    name: 'Spot Lighting',
    lights: [
      { id: 'spot', label: 'Spotlight', type: 'spot', color: '#ffffff', intensity: 5.0, position: [0, 8, 4], enabled: true, angle: 0.5, penumbra: 0.5 },
      { id: 'ambient-fill', label: 'Ambient Fill', type: 'directional', color: '#404060', intensity: 0.3, position: [-2, 2, 2], enabled: true },
    ],
  },
};

export class LightingSystem {
  constructor(scene) {
    this.scene = scene;
    this.currentPreset = '3point';
    this.activeLights = [];
    this.lightConfigs = {};
    this.fresnelMaterials = [];
    this.originalMaterials = new Map();

    // Deep clone preset configs so edits don't mutate defaults
    for (const [key, preset] of Object.entries(PRESETS)) {
      this.lightConfigs[key] = preset.lights.map((l) => ({ ...l, position: [...l.position] }));
    }

    // Subtle ambient for all presets
    this.ambient = new THREE.AmbientLight(0x222222, 0.3);
    scene.add(this.ambient);

    this._buildUI();
    this.applyPreset('3point');
  }

  applyPreset(presetKey) {
    this.currentPreset = presetKey;
    this._clearLights();
    this._restoreOriginalMaterials();

    const configs = this.lightConfigs[presetKey];
    for (const cfg of configs) {
      this._createLight(cfg);
    }

    if (presetKey === 'fresnel') {
      this._applyFresnelEffect();
    }

    this._renderControls();
    this._updatePresetTabs();
  }

  _createLight(cfg) {
    let light;
    if (cfg.type === 'spot') {
      light = new THREE.SpotLight(cfg.color, cfg.intensity, 0, cfg.angle ?? 0.5, cfg.penumbra ?? 0.5);
      light.target.position.set(0, 0, 0);
      this.scene.add(light.target);
    } else {
      light = new THREE.DirectionalLight(cfg.color, cfg.intensity);
    }

    light.position.set(...cfg.position);
    light.visible = cfg.enabled;
    this.scene.add(light);
    this.activeLights.push({ light, config: cfg });
  }

  _clearLights() {
    for (const { light } of this.activeLights) {
      if (light.target) this.scene.remove(light.target);
      this.scene.remove(light);
      light.dispose();
    }
    this.activeLights = [];
  }

  _applyFresnelEffect() {
    this.scene.traverse((child) => {
      if (child.isMesh && child.material) {
        const mat = child.material;
        if (!this.originalMaterials.has(child.uuid)) {
          this.originalMaterials.set(child.uuid, mat.clone());
        }

        // Inject a real view-dependent Fresnel rim glow via onBeforeCompile
        const rimColor = new THREE.Vector3(0.4, 0.7, 1.0); // cyan-ish rim
        const rimPower = 2.5;
        const rimIntensity = 1.2;

        mat.onBeforeCompile = (shader) => {
          shader.uniforms.u_rimColor = { value: rimColor };
          shader.uniforms.u_rimPower = { value: rimPower };
          shader.uniforms.u_rimIntensity = { value: rimIntensity };

          // Declare uniforms and varying in the vertex shader
          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            `#include <common>
varying vec3 vWorldNormal;
varying vec3 vViewDir;`
          );

          // Compute world normal and view direction in the vertex shader
          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vWorldNormal = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
vViewDir = normalize(cameraPosition - worldPos.xyz);`
          );

          // Declare varyings and uniforms in the fragment shader
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <common>',
            `#include <common>
varying vec3 vWorldNormal;
varying vec3 vViewDir;
uniform vec3 u_rimColor;
uniform float u_rimPower;
uniform float u_rimIntensity;`
          );

          // Add the Fresnel rim glow to the final output
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            `float rimDot = 1.0 - max(dot(normalize(vViewDir), normalize(vWorldNormal)), 0.0);
float rimFactor = pow(rimDot, u_rimPower) * u_rimIntensity;
gl_FragColor.rgb += u_rimColor * rimFactor;
#include <dithering_fragment>`
          );
        };

        // Force material recompilation
        mat.needsUpdate = true;
      }
    });
  }

  _restoreOriginalMaterials() {
    this.scene.traverse((child) => {
      if (child.isMesh && this.originalMaterials.has(child.uuid)) {
        child.material = this.originalMaterials.get(child.uuid).clone();
      }
    });
    this.originalMaterials.clear();
  }

  _buildUI() {
    const tabs = document.querySelectorAll('.preset-tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        this.applyPreset(tab.dataset.preset);
      });
    });
  }

  _updatePresetTabs() {
    document.querySelectorAll('.preset-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.preset === this.currentPreset);
    });
  }

  _renderControls() {
    const container = document.getElementById('light-controls');
    container.innerHTML = '';

    const configs = this.lightConfigs[this.currentPreset];
    for (const cfg of configs) {
      const group = document.createElement('div');
      group.className = 'light-group';

      const header = document.createElement('div');
      header.className = 'light-group-header';

      const title = document.createElement('span');
      title.className = 'light-group-title';
      title.textContent = cfg.label;

      const toggle = document.createElement('button');
      toggle.className = `light-toggle ${cfg.enabled ? 'on' : ''}`;
      toggle.addEventListener('click', () => {
        cfg.enabled = !cfg.enabled;
        toggle.classList.toggle('on', cfg.enabled);
        const entry = this.activeLights.find((e) => e.config.id === cfg.id);
        if (entry) entry.light.visible = cfg.enabled;
      });

      header.append(title, toggle);
      group.appendChild(header);

      // Color
      group.appendChild(this._makeColorRow('Color', cfg.color, (val) => {
        cfg.color = val;
        const entry = this.activeLights.find((e) => e.config.id === cfg.id);
        if (entry) entry.light.color.set(val);
      }));

      // Intensity
      group.appendChild(this._makeSliderRow('Intensity', cfg.intensity, 0, 10, 0.1, (val) => {
        cfg.intensity = val;
        const entry = this.activeLights.find((e) => e.config.id === cfg.id);
        if (entry) entry.light.intensity = val;
      }));

      // Position X/Y/Z
      const axes = ['x', 'y', 'z'];
      for (let i = 0; i < 3; i++) {
        group.appendChild(this._makeSliderRow(`Pos ${axes[i].toUpperCase()}`, cfg.position[i], -10, 10, 0.1, (val) => {
          cfg.position[i] = val;
          const entry = this.activeLights.find((e) => e.config.id === cfg.id);
          if (entry) entry.light.position.set(...cfg.position);
        }));
      }

      // Spot-specific controls
      if (cfg.type === 'spot') {
        group.appendChild(this._makeSliderRow('Cone Angle', cfg.angle ?? 0.5, 0.1, 1.5, 0.01, (val) => {
          cfg.angle = val;
          const entry = this.activeLights.find((e) => e.config.id === cfg.id);
          if (entry) entry.light.angle = val;
        }));

        group.appendChild(this._makeSliderRow('Penumbra', cfg.penumbra ?? 0.5, 0, 1, 0.01, (val) => {
          cfg.penumbra = val;
          const entry = this.activeLights.find((e) => e.config.id === cfg.id);
          if (entry) entry.light.penumbra = val;
        }));
      }

      container.appendChild(group);
    }
  }

  _makeSliderRow(label, value, min, max, step, onChange) {
    const row = document.createElement('div');
    row.className = 'control-row';

    const lbl = document.createElement('label');
    lbl.textContent = label;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = min;
    slider.max = max;
    slider.step = step;
    slider.value = value;

    const display = document.createElement('span');
    display.className = 'value-display';
    display.textContent = Number(value).toFixed(1);

    slider.addEventListener('input', () => {
      const val = parseFloat(slider.value);
      display.textContent = val.toFixed(1);
      onChange(val);
    });

    row.append(lbl, slider, display);
    return row;
  }

  _makeColorRow(label, value, onChange) {
    const row = document.createElement('div');
    row.className = 'control-row';

    const lbl = document.createElement('label');
    lbl.textContent = label;

    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = value;

    picker.addEventListener('input', () => {
      onChange(picker.value);
    });

    row.append(lbl, picker);
    return row;
  }

  dispose() {
    this._clearLights();
    this._restoreOriginalMaterials();
    if (this.ambient) {
      this.scene.remove(this.ambient);
      this.ambient.dispose();
    }
  }
}
