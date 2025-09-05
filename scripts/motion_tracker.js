import * as settings from './settings.js';
import {MotionTrackerDevice} from './motion_tracker_device.js'

console.log('MotionTracker: Module Loaded');

// Expose device class early for settings form (avoids undefined themelist)
if(!globalThis.MotionTrackerDevice) globalThis.MotionTrackerDevice = MotionTrackerDevice;

function mtDebug(msg, ...rest) { try { console.log(`MotionTracker: ${msg}`, ...rest); } catch(_) {} }

// Centralized audio path migration (handles legacy folder renames or moved assets)
function migrateAudioPaths(contextLabel = 'ready-hook') {
	try {
		mtDebug(`migrateAudioPaths start (${contextLabel})`);
		const moduleId = settings.REGISTER_CODE;
		if(!game?.settings) { mtDebug('migrateAudioPaths aborted: game.settings unavailable'); return false; }
		let cfg = game.settings.get(moduleId, 'settings');
		if(!cfg) { mtDebug('migrateAudioPaths: no settings object found'); return false; }
		if(!cfg.audio) { mtDebug('migrateAudioPaths: cfg.audio missing'); return false; }
		const soundKeys = ['wave','close','medium','far'];
		const changed = [];
		const validPrefix = settings.PATH; // e.g. modules/motion_tracker/
		const fallbackFilenames = {
			wave: 'motion_tracker_wave.ogg',
			close: 'motion_tracker_ping_close.ogg',
			medium: 'motion_tracker_ping_medium.ogg',
			far: 'motion_tracker_ping_far.ogg'
		};
		soundKeys.forEach(k => {
			try {
				const entry = cfg.audio[k];
				if(!entry) { mtDebug(`migrateAudioPaths: audio entry missing for key ${k}`); return; }
				const original = entry.src;
				if(!original) { mtDebug(`migrateAudioPaths: empty src for ${k}`); return; }
				const fileName = original.split('/').pop();
				// If already correct prefix & file exists keep it
				if(original.startsWith(validPrefix)) { mtDebug(`migrateAudioPaths: ${k} already valid -> ${original}`); return; }
				// If filename not one of known, keep but log
				if(!Object.values(fallbackFilenames).includes(fileName)) { mtDebug(`migrateAudioPaths: ${k} unknown filename kept -> ${original}`); return; }
				// Compute new expected path
				const newSrc = settings.moduleAsset(`sounds/${fileName}`);
				entry.src = newSrc;
				changed.push({key:k, from:original, to:newSrc});
			} catch(inner) { mtDebug(`migrateAudioPaths: error processing key ${k}`, inner); }
		});
		if(changed.length>0) {
			mtDebug('migrateAudioPaths: changes detected', changed);
			// Persist updated settings
			game.settings.set(moduleId, 'settings', cfg).then(()=> {
				mtDebug('migrateAudioPaths: settings saved');
				try { game.motion_tracker?.onSettingsChange(cfg); } catch(e) { mtDebug('migrateAudioPaths: onSettingsChange failed', e); }
			}).catch(e=> mtDebug('migrateAudioPaths: failed to save settings', e));
			return true;
		} else {
			mtDebug('migrateAudioPaths: no changes required');
		}
	} catch(err) { mtDebug('migrateAudioPaths: fatal error', err); }
	return false;
}

function hasAdminRights() {
	// Allow any user with at least Assistant role when gmOnly is enabled; otherwise everyone.
	try {
		const gmOnly = game.settings.get(settings.REGISTER_CODE, 'gmOnly');
		const isPrivileged = game.user?.hasRole?.(CONST.USER_ROLES.ASSISTANT);
		const allowed = isPrivileged || !gmOnly;
		mtDebug(`hasAdminRights -> gmOnly=${gmOnly} userRole=${game.user?.role} privileged=${isPrivileged} allowed=${allowed}`);
		return allowed;
	} catch(e) { mtDebug('hasAdminRights error', e); return true; }
}

// Disabled control group functions - using legacy renderSceneControls for original button placement
// function buildMotionTrackerTool() { ... }
// function injectMotionTrackerTool(controls) { ... }  
// function ensureDedicatedMotionTrackerGroup(controls) { ... }

// Disabled: v13 control group injection - prioritizing legacy renderSceneControls method for original button placement
// Hooks.on("getSceneControlButtons", controls => {
// 	try {
// 		if(!hasAdminRights()) return;
// 		// Normalize if wrapper provides object
// 		if(controls?.controls && Array.isArray(controls.controls)) controls = controls.controls;
// 		if(!Array.isArray(controls)) { mtDebug('getSceneControlButtons received non-array, skipping'); return; }
// 		const added = injectMotionTrackerTool(controls);
// 		const groupAdded = ensureDedicatedMotionTrackerGroup(controls);
// 		if(added) mtDebug('Tool added via getSceneControlButtons');
// 		if(groupAdded) mtDebug('Dedicated motiontracker group ensured');
// 	} catch(err) { console.warn('MotionTracker: failed to inject scene control button', err); }
// });

/**
     * Render Scene Controls Hook - Primary method for button placement
     */
Hooks.on("renderSceneControls", async (app, html, data) => {
	// Some v13 contexts may pass a plain HTMLElement instead of a jQuery object
	if(html && typeof html.find !== 'function') {
		try { html = $(html); } catch(e) { return; }
	}
	
	if(hasAdminRights())
	{
		const controlButtonIcon = `${settings.PATH}textures/motion_tracker_ico.webp`;
		const mtButtonHtml = await renderTemplate(`${settings.templatePath()}/menu_button.html`, {controlButtonIcon});
		
		// Try v13-specific selectors first, then fallback to older ones
		let targetControls = html.find?.('#scene-controls-layers'); // v13 layers menu
		if (!targetControls?.length) {
			targetControls = html.find?.('menu'); // Any menu
		}
		if (!targetControls?.length) {
			targetControls = html.find?.('.control-tools.main-controls'); // v12 fallback
		}

		if (!targetControls?.length) {
			return; // No suitable container found
		}

		// Don't add button if it already exists
		const existing = html.find("button[data-control='motion-tracker']");
		if (existing.length > 0) {
			return; // Button already exists
		}

		targetControls.append(mtButtonHtml);
		const mtButton = html.find("button[data-control='motion-tracker']");
		
		// Set initial active state
		if (game.motion_tracker?.window?.rendered) {
			mtButton.addClass('active');
		}
		
		mtButton.on("click", event => {
			event.preventDefault();
			game.motion_tracker?.toggle();
			// Re-render controls to update active state
			setTimeout(() => ui.controls?.render(true), 50);
		});
	}
	return;
});

// Hook registration moved to end of file after class definitions

/**
 * Main class to handle Motion Tracker Device.
 */
 export class MotionTracker
 {
	static get DEFAULT_OPTIONS()
	{
		return {
			useHighDPI:true,
			statusFilters: ['dead', 'unconscious', 'sleep', 'stun', 'paralysis', 'restrain', 'prone'],
			general:
			{
				speed: MotionTrackerDevice.TRACK_SPEED,
				theme: 'M314',
				useFakeSignals: false,
				applyScreenGlitch: false,
				enableFastTokenChange: true,  // Enable by default for better UX
				enableInverseStatus: false
			},
			rendering:
			{
				enablePostProcess: true
			},
			audio:
			{
				muted: true,
				volume: 1.,
				wave: {volume: 1., src: settings.moduleAsset('sounds/motion_tracker_wave.ogg')},
				close: {volume: 1., src: settings.moduleAsset('sounds/motion_tracker_ping_close.ogg')},
				medium: {volume: 1., src: settings.moduleAsset('sounds/motion_tracker_ping_medium.ogg')},
				far: {volume: 1., src: settings.moduleAsset('sounds/motion_tracker_ping_far.ogg')}
			}
		};
	}
    
	static DEFAULT_APPEARANCE(user = game.user)
	{
		return { dimensions: { w: game.settings.get(settings.REGISTER_CODE, 'size'), h: game.settings.get(settings.REGISTER_CODE, 'size') } };
	}
    
	static ALL_DEFAULT_OPTIONS(user = game.user)
	{
		return mergeObject(MotionTracker.DEFAULT_OPTIONS, MotionTracker.DEFAULT_APPEARANCE(user));
	}
    
	static get CONFIG()
	{
		return mergeObject(MotionTracker.DEFAULT_OPTIONS, game.settings.get(settings.REGISTER_CODE, 'settings'));
	}
    
	static APPEARANCE(user = game.user)
	{
			let userAppearance = {};
			try {
				// Only attempt flag retrieval if module is active in game.modules
				const modActive = game.modules?.get?.(settings.REGISTER_CODE)?.active;
				if(modActive && user?.getFlag) userAppearance = user.getFlag(settings.REGISTER_CODE, 'appearance') || {};
			} catch(e) { /* ignore, default appearance will be used */ }
			return mergeObject(MotionTracker.DEFAULT_APPEARANCE(user), userAppearance);
	}
    
	static ALL_CUSTOMIZATION(user = game.user)
	{
		return MotionTracker.APPEARANCE(user);
	}
    
	static ALL_CONFIG(user = game.user)
	{
		return mergeObject(MotionTracker.CONFIG, MotionTracker.APPEARANCE(user));
	}
    
	/**
	 * Ctor. Create and initialize a new motion tracker.
	 */
	constructor()
	{
		mtDebug('MotionTracker constructor start');
		this.window = null;
		this.openCloseListeners = [];
		// Ensure controls bar updates active state when window opens/closes
		this.openCloseListeners.push(() => ui.controls?.render(true));
		this.useFakeSignals = MotionTracker.CONFIG.general.useFakeSignals;
		this.enableFastTokenChange = MotionTracker.CONFIG.general.enableFastTokenChange;
		this.enableInverseStatus = MotionTracker.CONFIG.general.enableInverseStatus;
		
		console.log('MotionTracker: Constructor - FTC config value:', MotionTracker.CONFIG.general.enableFastTokenChange);
		console.log('MotionTracker: Constructor - FTC set to:', this.enableFastTokenChange);
		
		// Add a polling mechanism as a fallback for v13
		this.lastControlledTokenId = null;
		this.tokenCheckInterval = setInterval(() => {
			if (this.enableFastTokenChange && this.window && this.window.rendered && typeof canvas !== 'undefined' && canvas?.tokens) {
				const controlled = canvas.tokens.controlled || [];
				const currentTokenId = controlled.length > 0 ? controlled[0].document.actorId : null;
				
				if (currentTokenId !== this.lastControlledTokenId) {
					console.log('MotionTracker: Polling detected token change from', this.lastControlledTokenId, 'to', currentTokenId);
					this.lastControlledTokenId = currentTokenId;
					
					if (currentTokenId && controlled[0]) {
						// Update the window's reference token
						this.window.tokenId = currentTokenId;
						
						// Update the device's reference if available
						if (this.window.device) {
							const actor = game.actors.get(currentTokenId);
							if (actor) {
								this.window.device.tokenReference = actor;
								console.log('MotionTracker: Polling updated device reference to:', actor.name);
							}
						}
						
						// Send command to update other clients
						this.window.sendCommand(currentTokenId, 'changeTarget');
					}
				}
			}
		}, 1000); // Check every 1 second (less frequent than before)
		
		this._buildWindow();
		this._initListeners();
		this._welcomeMessage();
		mtDebug('MotionTracker constructor end');
	}
    
	/**
	 * Create the window that will host the canvas.
	 *
	 * @private
	 */
	_buildWindow()
	{
		mtDebug('_buildWindow invoked');
		this.window = new MotionTrackerWindow(this);
		this.currentCanvasPosition = MotionTracker.CONFIG.canvasZIndex;
		this.currentUseHighDPI = MotionTracker.CONFIG.useHighDPI;
	}
    
	/**
	 * Init listeners on windows resize and on click if auto hide has been disabled within the settings.
	 *
	 * @private
	 */
	_initListeners()
	{
		mtDebug('_initListeners setting up socket listeners');
		game.socket.on('module.motion_tracker', (request) =>
		{
			mtDebug('socket received request', request);
			if(game.user.hasRole(CONST.USER_ROLES.ASSISTANT))
			{
				this.window.recvCommand(request);
			}
			if(request.notify!=='notify' && request.senderId!==game.user.id)
			{
				switch(request.type)
				{
					case 'init':
					{
						mtDebug('Processing socket:init');
						const owner = game.users.get(request.ownerId);
						if(request.ownerId!==game.user.id && owner.role<game.user.role && game.user.hasRole(CONST.USER_ROLES.ASSISTANT))
							this.open(request.user, request.ownerId, request.tokenReferenceId, request.viewedSceneId);
						break;
					}
					case 'open':
					{
						mtDebug('Processing socket:open');
						if((request.targetId===null || request.targetId===game.user.id))
						{
							this.open(request.user, request.ownerId, request.tokenReferenceId, request.viewedSceneId, request.data);
						}
						break;
					}
					case 'close':
					{
						mtDebug('Processing socket:close');
						const sender = game.users.get(request.senderId);
						if((request.targetId===null || request.targetId===game.user.id) && sender.role>=game.user.role)
							this.closeAndNotify();
						break;
					}
					case 'changeTarget':
					{
						mtDebug('Processing socket:changeTarget');
						this.window.setData(request.user, request.ownerId, request.tokenReferenceId, request.viewedSceneId);
						break;
					}
					case 'fakeSignals':
					{
						mtDebug('Processing socket:fakeSignals');
						this.window.device.bMakeFakeSignals = !this.window.device.bMakeFakeSignals;
						if(request.fakedSignals !== undefined)
						{
							this.window.device.fakeSignals = request.fakedSignals;
						}
						break;
					}
					case 'applyScreenGlitch':
					{
						mtDebug('Processing socket:applyScreenGlitch');
						this.window.device.bApplyGlitchScreen = !this.window.device.bApplyGlitchScreen;
						break;
					}
				}
			}
		});
	}
    
	/**
	 * Show a private message to new players
	 */
	_welcomeMessage()
	{
		if(game.user != null && !game.user.getFlag(settings.REGISTER_CODE,'welcomeMessageShown'))
		{
			if(!game.user.getFlag(settings.REGISTER_CODE,'appearance'))
			{
				renderTemplate(settings.moduleAsset("templates/welcomeMessage.html"), {}).then((html)=>
				{
					let options = {
						whisper:[game.user.id],
						content: html
					};
					ChatMessage.create(options);
				});
			}
			game.user.setFlag(settings.REGISTER_CODE,'welcomeMessageShown',true);
		}
		if(game.user != null && !game.user.getFlag(settings.REGISTER_CODE, settings.VERSION))
		{
			renderTemplate(settings.moduleAsset("templates/updateMessage.html"), {}).then((html)=>
			{
				let options = {
					whisper:[game.user.id],
					content: html
				};
				ChatMessage.create(options);
			});
			game.user.setFlag(settings.REGISTER_CODE,settings.VERSION,true);
		}
	}
    
	/**
	 * Check if 3D simulation is enabled from the settings.
	 */
	isEnabled()
	{
		return MotionTracker.CONFIG.enabled && game.settings.get(settings.REGISTER_CODE, 'enabled');
	}
    
	/**
	 * Update the device with fresh new settings.
	 *
	 * @param settings
	 */
	update(settings)
	{
		this.window.update(settings);
	}

	_onPlayerUpdate()
	{
		if(this.window)
		{
			this.window._onPlayerUpdate();
		}
	}    

	_onControlToken(_token)
	{
		console.log('MotionTracker: _onControlToken called with token:', _token);
		console.log('MotionTracker: Current window exists:', !!this.window);
		console.log('MotionTracker: Admin rights:', hasAdminRights());
		console.log('MotionTracker: Current tokenId:', this.window?.tokenId);
		console.log('MotionTracker: FTC enabled:', this.window?.enableFastTokenChange);
		
		if(this.window && hasAdminRights() && (this.window.tokenId === null || this.window.enableFastTokenChange))
		{
			let user = game.user;
			let ownerId = game.user.id;
			let viewedScene = game.user.viewedScene;
			let tokenId = null;
			
			// Get the actor ID from the selected token
			if(_token !== null && _token !== undefined)
			{
				tokenId = _token.document.actorId;
				console.log('MotionTracker: Setting new reference token ID to:', tokenId);
			}
			else
			{
				console.log('MotionTracker: No token provided, keeping current reference');
				return;
			}
			
			// Update the tracker with the new reference token
			this.window.setData(user, ownerId, tokenId, viewedScene);
			this.window.sendCommand(/*target id*/tokenId, 'changeTarget');
			console.log('MotionTracker: Updated tracker reference to new token');
		}
		else
		{
			console.log('MotionTracker: Not updating tracker - conditions not met');
		}
	}
	/**
	 * Show the motion tracker animation based on data configuration made by the User.
	 *
	 * @param user the user who made the call (game.user by default).
	 * @param ownerId the owner of the motion tracker
	 * @param tokenId token of reference for the motion tracker
	 * @param viewedScene the scene watched by the motion tracker
	 * @returns {Promise<boolean>} when resolved true if the animation was displayed, false if not.
	 */
	async open(user = game.user, ownerId = game.user.id, tokenId = this.window.tokenId, viewedScene = game.user.viewedScene, _data = undefined)
	{
		mtDebug('MotionTracker.open called', {user, ownerId, tokenId, viewedScene, _data});
		this.window.setData(user, ownerId, tokenId, viewedScene);
		await this.window.render(_data, true);
		this.openCloseListeners.forEach(function(_callback)
		{
			_callback(true);
		});
		return new Promise((resolve, reject) =>
		{
			resolve();
		});
	}
	close()
	{
		mtDebug('MotionTracker.close called');
		
		// Clean up the polling interval
		if (this.tokenCheckInterval) {
			clearInterval(this.tokenCheckInterval);
			this.tokenCheckInterval = null;
			console.log('MotionTracker: Cleaned up token polling interval');
		}
		
		this.window.close();
	}

	closeAndNotify()
	{
		this.window.closeAndNotify();
	}

	resize(size)
	{
		if(this.window!==null && this.window!==undefined)
			this.window.resize(size);
	}

	toggle()
	{
		mtDebug('MotionTracker.toggle called (current state rendered='+this.window.rendered+')');
		if(this.window.rendered)
		{
			this.close(game.user.id);
			return false;
		}
		else
		{
			this.open();
			return true;
		}
	}

	onSettingsChange(data)
	{
		this.window.onSettingsChange(data);
	}
}

/**
 * Application window for the MotionTracker
 */
class MotionTrackerWindow extends Application
{
	constructor(_motionTracker, options={})
	{
		super(options);
		mtDebug('MotionTrackerWindow constructor');
		this.motionTracker = _motionTracker;
		this.windowElement = null;
		this.canvas = null;
		this.device = null;
		this.user = null;
		this.ownerId = null;
		this.tokenId = null;
		this.viewedSceneId = null;
		this.playerVisibility = [];
		
		// Copy FTC and other settings from parent
		this.enableFastTokenChange = _motionTracker.enableFastTokenChange;
		this.useFakeSignals = _motionTracker.useFakeSignals;
		this.enableInverseStatus = _motionTracker.enableInverseStatus;
		
		console.log('MotionTrackerWindow: Constructor - FTC copied from parent:', this.enableFastTokenChange);
	}

	static get defaultOptions()
	{
		return mergeObject(super.defaultOptions,
		{
			title: game.i18n.localize('MOTIONTRACKER.MotionTrackerDialogTitle'),
			id: "motion-tracker-window",
			template: settings.moduleAsset("templates/motion_tracker_window.html"),
			width: game.settings.get(settings.REGISTER_CODE, 'size'),
			height: "auto"
		})
	}

	/******************************
	 * @override
	 ******************************/
	getData(options)
	{
		let data = mergeObject(MotionTracker.CONFIG, game.settings.get(settings.REGISTER_CODE, 'settings'), { insertKeys: false, insertValues: false });
		data.ui = {
				isAdmin: game.user.hasRole(CONST.USER_ROLES.ASSISTANT)
				, fakeSignalsIcon: MotionTracker.CONFIG.general.useFakeSignals?'motion-tracker-options-use-fake-signals-ico':'motion-tracker-options-not-use-fake-signals-ico'
				, applyScreenGlitchIcon: MotionTracker.CONFIG.general.applyScreenGlitch?'motion-tracker-options-apply-screen-glitch-ico':'motion-tracker-options-not-apply-screen-glitch-ico'
				, audioMuteIcon: MotionTracker.CONFIG.audio.muted?'motion-tracker-options-unmute-ico':'motion-tracker-options-mute-ico'
				, fastTokenChangeIcon: MotionTracker.CONFIG.general.enableFastTokenChange?'motion-tracker-options-ftc-enabled-ico':'motion-tracker-options-ftc-disabled-ico'
				, inverseStatusIcon: MotionTracker.CONFIG.general.enableInverseStatus?'motion-tracker-options-inverse-status-enabled-ico':'motion-tracker-options-inverse-status-disabled-ico'
			};
		return data;
	}

	renderPlayerList()
	{
		let jqPlayerList = this.element.find('#motion-tracker-options-player-list');
		if(game.user.hasRole(CONST.USER_ROLES.ASSISTANT) && jqPlayerList.length>0)
		{
			jqPlayerList.empty();
			let playerList = jqPlayerList[0];
			// all button
			{
				let playerItem = document.createElement('div');
				let playerItemLink = document.createElement('a');
				let playerItemIco = document.createElement('i');
				playerItemIco.className='motion-tracker-show';
				playerItemLink.onclick = e=> {
					this.sendCommand(null, 'open', null,
					{
						useFakeSignals: this.device.bMakeFakeSignals,
						applyGlitchScreen: this.device.bApplyGlitchScreen,
						fakedSignals: this.device.getFakedSignals()
					});
				};
				playerItemLink.appendChild(playerItemIco);
				playerItemLink.appendChild(document.createTextNode(game.i18n.localize('MOTIONTRACKER.showToAll')));
				playerItem.appendChild(playerItemLink);
				playerList.appendChild(playerItem);
			}
			// per player button
			game.users.forEach(u =>
			{
				if(!u.isSelf)
				{
					let playerItem = document.createElement('div');
					let playerItemLink = document.createElement('a');
					let playerItemIco = document.createElement('i');
					playerItemIco.id = 'motion-tracker-visibility-'+u.id;
					playerItemIco.className='fas '+(this.playerVisibility[u.id]==='open'?'motion-tracker-hide-ico':'motion-tracker-show-ico');
					if(u._id==this.ownerId)
					{
						playerItemLink.className += 'motion-tracker-owner';
						playerItemLink.style.color = u.color;
					}
					if(!u.active)
					{
						playerItemLink.className = '';
						playerItemLink.style.color = '#888888';
						playerItemLink.style.textDecoration = 'line-through';
					}
					playerItemLink.onclick = e=>
					{
						this.sendCommand(
							u.id,
							this.playerVisibility[u.id]==='open'?'close':'open',
							null,
							{
								useFakeSignals: this.device.bMakeFakeSignals,
								applyGlitchScreen: this.device.bApplyGlitchScreen,
								fakedSignals: this.device.getFakedSignals()
							}
						);
					};
					playerItemLink.appendChild(playerItemIco);
					playerItemLink.appendChild(document.createTextNode(u.name));
					playerItem.appendChild(playerItemLink);
					playerList.appendChild(playerItem);
				}
			});
		}
	}

	/******************************
	 * @override
	 ******************************/
	async _render(_data = undefined, ...args)
	{
		mtDebug('MotionTrackerWindow._render called', {_data});
		if(this.rendered)
			return;
		// Render the application and restore focus
		await super._render(...args);

		const settingsData = game.settings.get(settings.REGISTER_CODE, 'settings');

		this.windowElement = this.element[0];
		this.windowElement.className += ' motion-tracker-dialog'; // necessary for Weyland mod
		this.windowElement.className += ' '+settingsData.general.theme;
		this.canvas = this.element.find('#motion-tracker-canvas')[0];
		for(let i = 0;i < this.windowElement.children.length; ++i)
		{
			this.windowElement.children[i].className+= ' '+settingsData.general.theme;
		}
		this.element.find('#motion-tracker-options')[0].className+= ' '+settingsData.general.theme;
		this.canvas.className += ' '+settingsData.general.theme;

		// content building
		this.renderPlayerList();

		// style force
		this.windowResetStyle();

		let config = MotionTracker.ALL_CONFIG();
		this.device = new MotionTrackerDevice(this.canvas, this.deviceIsReady.bind(this), config);
		this.device.setData(this.user, this.tokenId, this.viewedSceneId);
		if(_data.useFakeSignals !== undefined)
		{
			this.device.bMakeFakeSignals = _data.useFakeSignals;
		}
		if(_data.applyGlitchScreen !== undefined)
		{
			this.device.bApplyGlitchScreen = _data.applyGlitchScreen;
		}
		if(_data.fakedSignals !== undefined)
		{
			this.device.fakeSignals = _data.fakedSignals;
		}

		if(this.ownerId===game.user.id)
		{
			mtDebug('Window owner sending init');
			this.sendCommand(null, 'init');
		}
		this.sendCommand(game.user.id, 'open', 'notify');
	}

	windowResetStyle()
	{
		this.windowElement.style.width = null;
		this.windowElement.style.height = null;
		this.canvas.style.position = null;
	}

	deviceIsReady()
	{
		mtDebug('deviceIsReady fired');
		const settingsData = game.settings.get(settings.REGISTER_CODE, 'settings');
		this.element.find('canvas')[0].className += ' '+settingsData.general.theme;
	}
 
	/******************************
	 * @override
	 ******************************/
	activateListeners(html)
	{
		super.activateListeners(html);

		let updateButton = function(_html, _eval, _action, _cssEnabled, _cssDisabled)
		{
			if(_eval())
			{
				_html.find('.'+_cssEnabled).addClass(_cssDisabled).removeClass(_cssEnabled);
			}
			else
			{
				_html.find('.'+_cssDisabled).addClass(_cssEnabled).removeClass(_cssDisabled);
			}
			_action();
		};
		 
		html.find('.motion-tracker-options-toggle').click(
			e => {
				e.preventDefault();
				let contentElement = html.find('#motion-tracker-options-content');
				if(contentElement[0].style.display=='none' || contentElement[0].style.display=='')
				{
					html.find('.motion-tracker-options-open-ico').addClass('motion-tracker-options-close-ico').removeClass('motion-tracker-options-open-ico');
					contentElement[0].style.display='block';
				}
				else
				{
					html.find('.motion-tracker-options-close-ico').addClass('motion-tracker-options-open-ico').removeClass('motion-tracker-options-close-ico');
					contentElement[0].style.display='none';
				}
				this.windowResetStyle();
			}
		);
		html.find('.motion-tracker-options-use-fake-signals-toggle').click(
			e => {
				e.preventDefault();
				updateButton(html, () => this.device && this.device.bMakeFakeSignals
					, () => {
						this.device.bMakeFakeSignals = !this.device.bMakeFakeSignals;
						if(this.device)
							this.device.recomputeFakedSignals();
						this.sendCommand(null, 'fakeSignals', null, {fakedSignals:this.device.getFakedSignals()});
					}
					,'motion-tracker-options-use-fake-signals-ico', 'motion-tracker-options-not-use-fake-signals-ico'
				);
			})
		;
		html.find('.motion-tracker-options-apply-screen-glitch-toggle').click(
			e => {
				e.preventDefault();
				updateButton(html, () => this.device && this.device.bApplyGlitchScreen
					, () => {
						this.device.bApplyGlitchScreen = !this.device.bApplyGlitchScreen;
						this.sendCommand(null, 'applyScreenGlitch', null);
					}
					,'motion-tracker-options-apply-screen-glitch-ico', 'motion-tracker-options-not-apply-screen-glitch-ico'
				);
			})
		;
		html.find('.motion-tracker-options-mute-toggle').click(
			e => {
				e.preventDefault();
				updateButton(html, () => this.device && !this.device.isMuted()
					, () => { this.device && !this.device.isMuted()?this.device.mute():this.device.unMute(); }
					,'motion-tracker-options-mute-ico', 'motion-tracker-options-unmute-ico'
				);
			})
		;
		html.find('.motion-tracker-options-fastTokenChange-toggle').click(
			e => {
				e.preventDefault();
				updateButton(html, () => this.enableFastTokenChange, () => { this.enableFastTokenChange = !this.enableFastTokenChange; }
					,'motion-tracker-options-ftc-enabled-ico', 'motion-tracker-options-ftc-disabled-ico'
				);
			})
		;
		html.find('.motion-tracker-options-inverseStatus-toggle').click(
			e => {
				e.preventDefault();
				updateButton(html, () => this.device.enableInverseStatus, () => { this.device.enableInverseStatus = !this.device.enableInverseStatus; }
					,'motion-tracker-options-inverse-status-enabled-ico', 'motion-tracker-options-inverse-status-disabled-ico'
				);
			})
		;
	}

	_onPlayerUpdate()
	{
		if(this.rendered)
			this.renderPlayerList();
	}

	recvCommand(request)
	{
		mtDebug('MotionTrackerWindow.recvCommand', request);
		if(request.targetId==null)
		{
			game.users.forEach(u =>
			{
				if(u.active)
				{
					let type = request.type;
					if(type==='init' && u.hasRole(CONST.USER_ROLES.ASSISTANT))
						type='open';
					else if(type==='init')
						type = 'close';
					this.playerVisibility[u._id] = type;
					const classRemoved = type==='open'?'motion-tracker-show-ico':'motion-tracker-hide-ico';
					const classAdded = type==='open'?'motion-tracker-hide-ico':'motion-tracker-show-ico';
					this.element.find('#motion-tracker-visibility-'+u._id).addClass(classAdded).removeClass(classRemoved);
				}
				else
				{
					this.playerVisibility[u._id] = 'close';
					const classRemoved = 'motion-tracker-hide-ico';
					const classAdded = 'motion-tracker-show-ico';
					this.element.find('#motion-tracker-visibility-'+u._id).addClass(classAdded).removeClass(classRemoved);
				}
			});
		}
		else
		{
			let type = request.type;
			this.playerVisibility[request.targetId] = type;
			const classRemoved = type==='open'?'motion-tracker-show-ico':'motion-tracker-hide-ico';
			const classAdded = type==='open'?'motion-tracker-hide-ico':'motion-tracker-show-ico';
			this.element.find('#motion-tracker-visibility-'+request.targetId).addClass(classAdded).removeClass(classRemoved);
		}
		if(request.senderId!==null || request.senderId!==undefined)
		{
			let type = request.type;
			this.playerVisibility[request.senderId] = type;
			const classRemoved = type==='open'?'motion-tracker-show-ico':'motion-tracker-hide-ico';
			const classAdded = type==='open'?'motion-tracker-hide-ico':'motion-tracker-show-ico';
			this.element.find('#motion-tracker-visibility-'+request.senderId).addClass(classAdded).removeClass(classRemoved);
		}
		this.renderPlayerList();
	}

	sendCommand(target, type, notify=null, object = undefined)
	{
		mtDebug('MotionTrackerWindow.sendCommand', {target, type, notify, object});
		game.socket.emit('module.motion_tracker',
		{
			type: type,
			ownerId: this.ownerId,
			user: this.user,
			tokenReferenceId: this.tokenId,
			viewedSceneId: this.viewedSceneId,
			targetId: target,
			senderId: game.user.id,
			notify: notify,
			data: object
		});
	}

	resize(size)
	{
		if(this.windowElement!==null && this.windowElement!==undefined && this.canvas!==null && this.canvas!==undefined)
		{
			this.windowElement.style.width = size+'px';
			this.windowElement.style.minHeight = size+'px';
			this.windowElement.style.height = 'auto';
			if(this.device!==null && this.device!==undefined)
				this.device.resize(size);
		}
	}
	closeDevice()
	{
		if(this.device)
		{
			this.device.stop();
			delete this.device;
			this.device = null;
		}
	}
 
	closeAndNotify(options)
	{
		mtDebug('MotionTrackerWindow.closeAndNotify');
		this.sendCommand(game.user.id, 'close', 'notify');
		this.closeDevice();
		return super.close(options);
	}
 
	close(options)
	{
		mtDebug('MotionTrackerWindow.close');
		this.motionTracker.openCloseListeners.forEach(function(_callback)
		{
			_callback(false);
		});
		const owner = game.users.get(this.ownerId);
		if(this.ownerId===game.user.id || owner.role<game.user.role && game.user.hasRole(CONST.USER_ROLES.ASSISTANT))
		{
			this.sendCommand(null, 'close');
		}
		else
		{
			this.sendCommand(game.user.id, 'close', 'notify');
		}
		this.closeDevice();
		return super.close(options);
	}

	setData(user, ownerId, tokenId, sceneId)
	{
		this.user = user;
		this.ownerId = ownerId;
		this.tokenId = tokenId;
		this.viewedSceneId = sceneId;
		if(this.device !== null)
		{
			this.device.setData(this.user, this.tokenId, this.viewedSceneId);
		}
	}
    
	/**
	 * Update the device with fresh new settings.
	 *
	 * @param settings
	 */
	update(settings)
	{
		this.device.update(settings);
	}

	onSettingsChange(data)
	{
		mtDebug('MotionTrackerWindow.onSettingsChange', data);
		if(this.device!==null)
			this.device.onSettingsChange(data);
	}
 }

// ===== HOOK REGISTRATIONS (after class definitions) =====

Hooks.on('init', ()=>
{
	mtDebug('Hook:init fired');
	// Ensure we know the actual installed folder (important for forks/renamed dirs)
	settings.computeModulePath();
	settings.registerSettings((data)=>
	{
		mtDebug('registerSettings callback invoked with data', data);
		if(game.motion_tracker)
		{
			mtDebug('Resizing existing motion_tracker with new size', data);
			game.motion_tracker.resize(data);
		}
	});

	if(game.motion_tracker===undefined || game.motion_tracker===null)
	{
		mtDebug('Creating new MotionTracker instance during init');
		game.motion_tracker = new MotionTracker();
		// Attempt early migration (in case ready not reached or order issues)
		migrateAudioPaths('init-post-instantiation');
	}

	// handlebars helpers
	// equality check helper
	try {
		Handlebars.registerHelper('ife', function (v1, v2, options) {
			return (v1 === v2) ? options.fn(this) : options.inverse(this);
		});
		mtDebug('Registered Handlebars helper: ife');
	} catch(e) { mtDebug('Failed to register Handlebars helper ife', e); }
});

Hooks.on('ready', ()=>
{
	console.log('MotionTracker: ready hook');
	mtDebug('Hook:ready fired');
	
	// Wait a bit to ensure everything is loaded, then register status effect
	setTimeout(() => {
		// Ensure status effect (add or update icon path if already present)
		try {
			console.log('MotionTracker: Starting status effect registration');
			console.log('MotionTracker: Current CONFIG.statusEffects length:', CONFIG.statusEffects.length);
			console.log('MotionTracker: Available MotionTrackerDevice:', !!MotionTrackerDevice);
			console.log('MotionTracker: Current PATH:', settings.PATH);
			
			// Ensure path is computed
			settings.computeModulePath();
			console.log('MotionTracker: PATH after computeModulePath:', settings.PATH);
			
			console.log('MotionTracker: MotionTrackerDevice.STATUS_MOTIONLESS:', MotionTrackerDevice.STATUS_MOTIONLESS);
			
			const effectId = MotionTrackerDevice.STATUS_MOTIONLESS.id;
			console.log('MotionTracker: Looking for existing effect with id:', effectId);
			
			let existing = CONFIG.statusEffects.find(e => e.id === effectId);
			console.log('MotionTracker: Existing effect found:', existing);
			
			const newIcon = settings.moduleAsset('textures/motion_tracker_status_ico.webp');
			console.log('MotionTracker: New icon path:', newIcon);
			
			// Clean up any old status effects with problematic IDs
			CONFIG.statusEffects = CONFIG.statusEffects.filter(e => e.id !== 'MotionTracker.motionless');
			console.log('MotionTracker: Removed old MotionTracker.motionless effects');
			
			if(existing) { 
				console.log('MotionTracker: Updating existing effect icon from', existing.icon, 'to', newIcon);
				existing.icon = newIcon; 
			}
			else {
				const newEffect = {...MotionTrackerDevice.STATUS_MOTIONLESS, icon: newIcon};
				console.log('MotionTracker: Adding new status effect:', newEffect);
				CONFIG.statusEffects.push(newEffect);
			}
			
			console.log('MotionTracker: Final CONFIG.statusEffects length:', CONFIG.statusEffects.length);
			console.log('MotionTracker: Status effect registration completed successfully');
		} catch(e) { 
			console.error('MotionTracker: Status effect registration failed with error:', e);
			mtDebug('Status effect registration failed', e); 
		}
	}, 100);

	// Disabled: UI fallbacks - using primary renderSceneControls hook for button placement
	// setTimeout(() => {
	// 	if(!hasAdminRights()) return;
	// 	const list = ui.controls?.controls;
	// 	if(Array.isArray(list) && !list.some(c => c.tools?.some(t => t.name==='motion-tracker'))) {
	// 		const added = injectMotionTrackerTool(list);
	// 		if(added) { mtDebug('Fallback injection (controls array) succeeded'); ui.controls.render(true); }
	// 	}
	// }, 250);

	// Disabled: floating button fallback - using primary toolbar button placement
	// setTimeout(() => { if(hasAdminRights()) ensureFloatingButton(); }, 800);

	// Add global debug and utility functions
	window.motionTrackerRefreshStatusEffect = () => {
		console.log('MotionTracker: Manually refreshing status effect...');
		const newIcon = settings.moduleAsset('textures/motion_tracker_status_ico.webp');
		const newEffect = {
			id: 'motionless',
			name: 'Motionless',
			label: 'Motionless',
			icon: newIcon,
			description: 'This token does not appear on motion trackers'
		};
		
		// Clean up any problematic effects
		CONFIG.statusEffects = CONFIG.statusEffects.filter(e => e.id !== 'MotionTracker.motionless' && e.id !== '');
		
		// Add or update the effect
		const existingIndex = CONFIG.statusEffects.findIndex(e => e.id === 'motionless');
		if (existingIndex >= 0) {
			CONFIG.statusEffects[existingIndex] = newEffect;
		} else {
			CONFIG.statusEffects.push(newEffect);
		}
		
		console.log('MotionTracker: Status effect refreshed');
		return newEffect;
	};
	
	window.motionTrackerCheckFTC = () => {
		console.log('MotionTracker: === Fast Token Change Debug Info ===');
		console.log('MotionTracker: FTC enabled in config:', MotionTracker.CONFIG.general.enableFastTokenChange);
		console.log('MotionTracker: FTC enabled in window:', game.motion_tracker?.window?.enableFastTokenChange);
		console.log('MotionTracker: Current window exists:', !!game.motion_tracker?.window);
		console.log('MotionTracker: Current tokenId:', game.motion_tracker?.window?.tokenId);
		if (typeof canvas !== 'undefined' && canvas?.tokens) {
			console.log('MotionTracker: Selected tokens:', canvas.tokens.controlled.map(t => ({id: t.id, actorId: t.document.actorId, name: t.name})));
		}
		
		if (game.motion_tracker?.window) {
			game.motion_tracker.window.enableFastTokenChange = true;
			console.log('MotionTracker: Enabled FTC for this session');
		}
		
		return game.motion_tracker?.window?.enableFastTokenChange;
	};

	// Auto-run the fix functions after everything is loaded
	setTimeout(() => {
		if (window.motionTrackerRefreshStatusEffect) {
			console.log('MotionTracker: Auto-running status effect refresh...');
			window.motionTrackerRefreshStatusEffect();
		}
		
		if (window.motionTrackerCheckFTC) {
			console.log('MotionTracker: Auto-running FTC enablement...');
			window.motionTrackerCheckFTC();
		}
		
		console.log('MotionTracker: Auto-fixes completed');
	}, 2000); // Wait 2 seconds after ready to ensure everything is loaded

	// Attempt migration 
	try { migrateAudioPaths('ready'); } catch(e) { mtDebug('migrateAudioPaths threw during ready', e); }
});

Hooks.on('updatePlayer', () =>
{
	if(game.motion_tracker)
	{
		game.motion_tracker._onPlayerUpdate();
	}
});

Hooks.on('controlToken', (_token) =>
{
	console.log('MotionTracker: controlToken hook fired with token:', _token?.name, _token?.id);
	if(game.motion_tracker)
	{
		// If FTC is enabled and tracker is open, update the reference token and refresh
		if (game.motion_tracker.window && 
			game.motion_tracker.window.enableFastTokenChange && 
			game.motion_tracker.window.rendered) {
			
			const newTokenId = _token?.document?.actorId;
			if (newTokenId) {
				console.log('MotionTracker: Updating reference token to:', newTokenId, 'for token:', _token.name);
				
				// Update the reference token in the window
				game.motion_tracker.window.tokenId = newTokenId;
				
				// Update the device's token reference if it exists
				if (game.motion_tracker.window.device) {
					// Find the actor for the new token
					const actor = game.actors.get(newTokenId);
					if (actor) {
						game.motion_tracker.window.device.tokenReference = actor;
						console.log('MotionTracker: Updated device reference to actor:', actor.name);
					}
				}
				
				// Send a command to update other clients if needed
				game.motion_tracker.window.sendCommand(newTokenId, 'changeTarget');
			}
		}
		
		// Keep the original method call as backup
		game.motion_tracker._onControlToken(_token);
	}
});

// Monitor token control changes (only after canvas is ready)
Hooks.once('canvasReady', () => {
	console.log('MotionTracker: Canvas ready, setting up token monitoring');
	
	if (canvas?.tokens?.on) {
		canvas.tokens.on('controlToken', (token, controlled) => {
			console.log('MotionTracker: canvas.tokens.controlToken event:', token?.name, 'controlled:', controlled);
			if (controlled && game.motion_tracker) {
				game.motion_tracker._onControlToken(token);
			}
		});
	}
});
