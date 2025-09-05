// Removed imports of MotionTracker and MotionTrackerDevice to avoid circular dependency
// (they import this module). Any defaults needing those classes are merged later
// where they are actually used.

export function registerSettings(callbackResize)
{
  gmOnly_Settings(callbackResize);
}

export const VERSION = '1.4.1';
export const REGISTER_CODE = 'motion_tracker';
export const MIN_SIZE = 64;
export const MAX_SIZE = 512;
export const MAX_PING_SIZE = 64;
// Base path is dynamic so the module can function even if the directory name differs from the id (e.g. V13fix forks)
export let PATH = `modules/${REGISTER_CODE}/`;

// Early best-effort dynamic detection
(function(){
	try {
		console.log('MotionTracker: Starting early path detection');
		if (typeof document === 'undefined') return;
		for (const s of Array.from(document.getElementsByTagName('script'))) {
			if (!s.src) continue;
			const src = s.src.replace(/\\/g,'/');
			console.log('MotionTracker: Checking script src:', src);
			const m = src.match(/modules\/([^/]+)\/scripts\/motion_tracker\.js$/);
			if (m) { 
				const folder = m[1]; 
				console.log('MotionTracker: Found motion_tracker.js in folder:', folder);
				if (folder && folder !== REGISTER_CODE) {
					PATH = `modules/${folder}/`;
					console.log('MotionTracker: Updated PATH to detected folder:', PATH);
				}
				break; 
			}
		}
		console.log('MotionTracker: Early path detection completed, final PATH:', PATH);
	} catch(e) { console.warn('MotionTracker: early path detection failed (non-fatal).', e); }
})();

function detectRealPath() { /* detection already performed */ }
export function computeModulePath() {
	try {
		// Only log if PATH is not already set to avoid spam
		if (!PATH || PATH === '') {
			console.log('MotionTracker: computeModulePath() called, current PATH:', PATH);
		}
		
		const mod = game?.modules?.get(REGISTER_CODE);
		
		// In v13, try multiple approaches to get the correct path
		let detectedPath = null;
		
		if (mod?.path) {
			detectedPath = mod.path;
		} else if (mod?.id) {
			// Fallback: construct path from module ID
			detectedPath = `modules/${mod.id}/`;
		} else {
			// Final fallback: try to extract from script tags again
			try {
				for (const s of Array.from(document.getElementsByTagName('script'))) {
					if (!s.src) continue;
					const src = s.src.replace(/\\/g,'/');
					const m = src.match(/modules\/([^/]+)\/scripts\/motion_tracker\.js$/);
					if (m) { 
						detectedPath = `modules/${m[1]}/`;
						break; 
					}
				}
			} catch(e) {
				// Silently fail
			}
		}
		
		if (detectedPath) {
			let p = detectedPath.replace(/\\/g,'/');
			if (!p.endsWith('/')) p += '/';
			// Only update PATH if the resolved path is a web-accessible relative path (starts with modules/)
			if(p.startsWith('modules/')) {
				PATH = p;
			}
		}
	} catch(e) {
		// Silently handle errors
	}
	return PATH;
}

export function templatePath() { 
	// Only call computeModulePath if PATH is not set
	if (!PATH || PATH === '') {
		computeModulePath(); 
	}
	const result = `${PATH}templates`;
	// console.log('MotionTracker: templatePath() returning:', result);
	return result;
}
export function moduleAsset(relative) { 
	// Only call computeModulePath if PATH is not set
	if (!PATH || PATH === '') {
		computeModulePath(); 
	}
	const result = `${PATH}${relative}`;
	// console.log('MotionTracker: moduleAsset(' + relative + ') returning:', result);
	return result;
}

function gmOnly_Settings(callbackResize)
{

	game.settings.register(REGISTER_CODE, 'enabled',
	{
		scope: 'world',
		type: Boolean,
		default: true,
		config: false
	});

	game.settings.register(REGISTER_CODE,'gmOnly',
	{
		name : 'MOTIONTRACKER.gmOnlyTitle',
		hint : 'MOTIONTRACKER.gmOnlyHint',
		scope :'world',
		config : true,
		default : true,
		type : Boolean
	});

	game.settings.register(REGISTER_CODE,'seePlayers',
	{
		name : 'MOTIONTRACKER.seePlayersTitle',
		hint : 'MOTIONTRACKER.seePlayersHint',
		scope :'world',
		config : true,
		default : true,
		type : Boolean
	});

	game.settings.register(REGISTER_CODE,'size',
	{
		name : 'MOTIONTRACKER.sizeTitle',
		hint : 'MOTIONTRACKER.sizeHint',
		scope :'world',
		config : true,
		type: Number,
		default: 200,
		range: {
		    min: MIN_SIZE,
		    max: MAX_SIZE,
		    step: 10
		},
		onChange: settings =>
		{
			callbackResize(settings)
		}
	});

	game.settings.register(REGISTER_CODE,'maxDistance',
	{
		name : 'MOTIONTRACKER.maxDistanceTitle',
		hint : 'MOTIONTRACKER.maxDistanceHint',
		scope :'world',
		config : true,
		type: Number,
		default: 80,
		range: {
		    min: 5,
		    max: 100,
		    step: 1
		}
	});

	game.settings.registerMenu(REGISTER_CODE, 'motion_tracker', {
	    name: 'MOTIONTRACKER.config',
	    label: 'MOTIONTRACKER.configTitle',
	    hint: 'MOTIONTRACKER.configHint',
	    icon: 'fas motion-tracker-ico',
	    type: MotionTrackerConfig,
	    restricted: false
	});

	game.settings.register(REGISTER_CODE, 'settings', {
	    name: 'Motion Tracker Settings',
	    scope: 'world',
	    // Use empty object to avoid referencing MotionTracker during module eval (prevents circular import)
	    default: {},
	    type: Object,
	    config: false
	});
}

/**
 * Form application to configure settings of the Motion Tracker.
 */
class MotionTrackerConfig extends FormApplication
{
	static get defaultOptions() {
		return mergeObject(super.defaultOptions,
		{
			title: game.i18n.localize("MOTIONTRACKER.configTitle"),
			id: "motion-tracker-config",
			template: `${templatePath()}/motion_tracker_config.html`,
			width: 500,
			height: "auto",
			closeOnSubmit: true,
			tabs: [{navSelector: ".tabs", contentSelector: "form", initial: "general"}]
		})
	}

	getData(options)
	{
		console.log('MotionTracker: MotionTrackerConfig.getData() called');
		// Access MotionTracker & MotionTrackerDevice lazily to avoid circular import timing issues
		const MT = globalThis.MotionTracker ?? (game.motion_tracker ? game.motion_tracker.constructor : null);
		const MTD = globalThis.MotionTrackerDevice ?? null;
		console.log('MotionTracker: MT available:', !!MT, 'MTD available:', !!MTD);
		
		let baseConfig = {};
		if (MT && MT.CONFIG) {
			baseConfig = MT.CONFIG;
			console.log('MotionTracker: Using MT.CONFIG as baseConfig:', baseConfig);
		} else {
			console.log('MotionTracker: MT.CONFIG not available, using empty baseConfig');
		}
		
		const currentSettings = game.settings.get(REGISTER_CODE, 'settings');
		console.log('MotionTracker: Current settings from game.settings:', currentSettings);
		
		let data = mergeObject(baseConfig, currentSettings, { insertKeys: false, insertValues: false });
		console.log('MotionTracker: Merged data after baseConfig + settings:', data);
		
		data.general.useFakeSignalsChecked = data.general.useFakeSignals ? 'checked':'';
		data.general.applyScreenGlitchChecked = data.general.applyScreenGlitch ? 'checked':'';
		data.general.enableFastTokenChangeChecked = data.general.enableFastTokenChange?'checked':'';
		data.general.enableInverseStatusChecked = data.general.enableInverseStatus?'checked':'';
		data.rendering.enablePostProcessChecked = data.rendering.enablePostProcess?'checked':'';
		data.audio.mutedChecked = data.audio.muted?'checked':'';
		data.statusFiltersExt = [];
		
		console.log('MotionTracker: Processing CONFIG.statusEffects, length:', CONFIG.statusEffects.length);
		CONFIG.statusEffects.forEach(s => {
			console.log('MotionTracker: Processing status effect:', s.id, 'icon:', s.icon);
			data.statusFiltersExt.push({
				id: s.id,
				label: game.i18n.localize(s.label),
				icon: s.icon,
				status: (MTD && MTD.STATUS_MANDATORY.find(id=> id===s.id))?'mandatory':(data.statusFilters.find(id => id===s.id)!==undefined?'selected':'')
			});
		});
		
		console.log('MotionTracker: Final statusFiltersExt:', data.statusFiltersExt);
		
		data.isGM = game.user.hasRole(CONST.USER_ROLES.ASSISTANT);
		data.general.themelist = [];
		if(MTD) {
			MTD.THEME_LIST.forEach(t => data.general.themelist.push({value: t, selected:t===data.general.theme?'selected':''}));
		} else {
			// Fallback hard-coded list if device not ready yet
			['M314','Arious'].forEach(t => data.general.themelist.push({value: t, selected:t===data.general.theme?'selected':''}));
		}
		
		console.log('MotionTracker: Final getData() result:', data);
		return data;
	}

	activateListeners(html)
	{
		super.activateListeners(html);
		html.find('button[name="reset"]').click(this._onReset.bind(this));
		html.find('.status-item').click(event =>
			{
				event.preventDefault();
				let element = $(event.currentTarget);
				if(element.hasClass('mandatory'))
				{
					return;
				}
				else if(element.hasClass('selected'))
				{
					element.removeClass('selected');
					element.next().val('');
				}
				else
				{
					element.addClass('selected');
					element.next().val('selected');
				}
			});
		html.find('file-picker').click(event =>
		{
			event.preventDefault();
			let target = button.getAttribute('data-target');
			let fp = FilePicker.fromButton(button);
			this.filepickers.push({
				target: target,
				app: fp
			});
			fp.browse();
		});
	}

	_onReset(event)
	{
		event.preventDefault();
		Dialog.confirm({
			title: game.i18n.localize('MOTIONTRACKER.SettingsConfirmTitle'),
			content: `<p>${game.i18n.localize('MOTIONTRACKER.SettingsConfirmContent')}</p>`,
			yes: () => 
			{
				// Lazy require default options if MotionTracker exists
				const MT = globalThis.MotionTracker ?? (game.motion_tracker ? game.motion_tracker.constructor : null);
				if(MT) game.settings.set(REGISTER_CODE, 'settings', MT.DEFAULT_OPTIONS);
				this.render();
			},
			no: () => {},
			defaultYes: false
		       });
	}

	async _updateObject(event, formData)
	{
		console.log('MotionTracker: _updateObject called with formData:', formData);
		let statusFiltersTraited = [];
		Object.entries(formData).forEach(e =>
			{
				let found = e[0].match(/statusFilters\[(?<id>.*)\]/);
				if(found!==null && found.groups!==null && e[1]==='selected')
				{
					statusFiltersTraited.push(found.groups.id);
				}
			});
		let data =
		{
			general:
			{
				speed: formData['scan-speed'],
				theme: formData['theme'],
				useFakeSignals: formData['useFakeSignals'],
				applyScreenGlitch: formData['applyScreenGlitch'],
				enableFastTokenChange: formData['enableFastTokenChange'],
				enableInverseStatus: formData['enableInverseStatus']
			},
			statusFilters: statusFiltersTraited,
			rendering:
			{
				enablePostProcess: formData['enablePostProcess']
			},
			audio:
			{
				muted: formData['muted'],
				volume: formData['volume-main'],
				wave: { volume: formData['volume-wave'], src: formData['path-wave'] },
				close: { volume: formData['volume-close'], src: formData['path-close'] },
				medium: { volume: formData['volume-medium'], src: formData['path-medium'] },
				far: { volume: formData['volume-far'], src: formData['path-far'] }
			}
		};

		console.log('MotionTracker: Settings data prepared:', data);

		// Get current settings and merge (avoid circular dependency)
		const currentSettings = game.settings.get(REGISTER_CODE, 'settings');
		console.log('MotionTracker: Current settings retrieved:', currentSettings);
		
		// Use lazy loading approach for MotionTracker.CONFIG
		const MT = globalThis.MotionTracker ?? (game.motion_tracker ? game.motion_tracker.constructor : null);
		let baseConfig = {};
		if (MT && MT.CONFIG) {
			baseConfig = MT.CONFIG;
			console.log('MotionTracker: Using MotionTracker.CONFIG as base:', baseConfig);
		} else {
			console.log('MotionTracker: MotionTracker.CONFIG not available, using current settings as base');
			baseConfig = currentSettings;
		}
		
		let settings = mergeObject(baseConfig, data, { insertKeys: false, insertValues: false });
		console.log('MotionTracker: Final merged settings:', settings);

		if(game.motion_tracker)
		{
			console.log('MotionTracker: Calling onSettingsChange');
			game.motion_tracker.onSettingsChange(settings);
		} else {
			console.log('MotionTracker: game.motion_tracker not available for onSettingsChange');
		}

		console.log('MotionTracker: Saving settings to game.settings');
		await game.settings.set(REGISTER_CODE, 'settings', settings);
		console.log('MotionTracker: Settings saved successfully');
	}

	close(options)
	{
		super.close(options);
	}
}