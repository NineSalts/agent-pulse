import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {AgentCard} from './lib/card.js';
import {CloudUsageClient} from './lib/cloud.js';

export default class AgentPulseExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._settingsSignals = [];
        this._card = null;
        this._cloud = null;

        this._card = new AgentCard(this._settings);

        this._cloud = new CloudUsageClient(this._settings, {
            onUpdate: (provider, snapshot) => this._card?.setSnapshot(provider, snapshot),
            onNotice: message => Main.notify('Agent Pulse', message),
            isLocked: () => Main.sessionMode.isLocked,
        });
        this._card.setSnapshots(this._cloud.snapshots);
        this._cloud.start();

        this._overviewShown = Main.overview.connect('shown', () => this._card?.setOverviewVisible(true));
        this._overviewHidden = Main.overview.connect('hidden', () => this._card?.setOverviewVisible(false));
        this._monitorsChanged = Main.layoutManager.connect('monitors-changed',
            () => this._card?.constrainToWorkArea());
        this._card.setOverviewVisible(Main.overview.visible);

        this._settingsSignals.push(this._settings.connect('changed::config-revision',
            () => this._cloud?.configurationChanged()));
        this._settingsSignals.push(this._settings.connect('changed::glm-region',
            () => this._cloud?.providerConfigurationChanged('glm')));
        this._settingsSignals.push(this._settings.connect('changed::refresh-seconds',
            () => this._cloud?.refreshIntervalChanged()));
        for (const key of ['kimi-enabled', 'deepseek-enabled', 'glm-enabled']) {
            this._settingsSignals.push(this._settings.connect(`changed::${key}`,
                () => this._cloud?.refreshAll(false)));
        }
    }

    disable() {
        for (const id of this._settingsSignals ?? [])
            this._settings.disconnect(id);
        this._settingsSignals = [];
        if (this._overviewShown)
            Main.overview.disconnect(this._overviewShown);
        if (this._overviewHidden)
            Main.overview.disconnect(this._overviewHidden);
        if (this._monitorsChanged)
            Main.layoutManager.disconnect(this._monitorsChanged);
        this._overviewShown = 0;
        this._overviewHidden = 0;
        this._monitorsChanged = 0;

        this._cloud?.destroy();
        this._cloud = null;
        this._card?.destroy();
        this._card = null;
        this._settings = null;
    }
}
