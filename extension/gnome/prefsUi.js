// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – content of the preferences window (GTK/Adwaita, GNOME only); prefs.js is the
// entry point. Separate so tests/gnome/prefs_smoke.js can build the window without a shell.
//
// Based on prefs.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';

import {_} from '../core/i18n.js';
import {LANGUAGE_NAMES, applyLanguage, availableLanguages} from './language.js';

/** Fills the preferences window; `ext` is the ExtensionPreferences object (path, metadata, gettext). */
export function buildPreferences(window, settings, ext) {
    applyLanguage(ext, settings.get_string('language'));
    window.default_height = 1050;

    //panel page:
    let page = addPreferencesPage(window,_('Panel'),'computer-symbolic');

    let group = addGroup(page,_('Language'));
    const languages = {[_('System language')]: ''};
    availableLanguages(ext).forEach(code => { languages[LANGUAGE_NAMES[code] ?? code] = code; });
    // a stored language that is not shipped (any more) stays visible instead of breaking the selection
    const storedLanguage = settings.get_string('language');
    if (!Object.values(languages).includes(storedLanguage))
        languages[LANGUAGE_NAMES[storedLanguage] ?? storedLanguage] = storedLanguage;
    addDropDown(settings,group,'language',_('Language'),languages,_('Applies to the pop-up immediately and to this window when reopened'),150);

    group = addGroup(page,_('Icon'));
    const [showIconDropDown] = addDropDown(settings,group,'show-icon',_('Show source icon'),{[_('off')]:'',[_('left')]:'left',[_('right')]:'right'},undefined);
    addSpinButton(settings,group,'icon-padding', _('Icon padding'), 0, 50, undefined);
    addSwitch(settings,group,'show-output-icon',_('Show audio output'),_('Icon for headphones, Bluetooth, HDMI or another device; nothing for the built-in speakers'));
    addSwitch(settings,group,'symbolic-source-icon', _('Use symbolic source icon'), _('Uses an icon that follows the shell\'s color scheme'));
    addSwitch(settings,group,'use-album',_('Use album art as icon when available'),undefined);
    addSpinButton(settings,group,'icon-desaturation',_('Icon desaturation (in %)'),0,100,_('0% full color, 100% greyscale'));
    addSpinButton(settings,group,'album-size',_('Album art scaling (in %)'),20,250,undefined);
    addSpinButton(settings,group,'album-radius',_('Album art corner radius (in %)'),0,100,_('0% for square, ~25% for rounded corners, 100% for circle'));

    group = addGroup(page,_('Position'));
    const [extensionPlaceDropDown] = addDropDown(settings,group,'extension-place',_('Extension place'),{[_('left')]:'left',[_('center')]:'center',[_('right')]:'right'},undefined);
    addSpinButton(settings,group,'extension-index',_('Extension index'),0,20,_('Set widget location with respect to other adjacent widgets'));
    addSpinButton(settings,group,'left-padding',_('Left padding'),0,500,undefined);
    addSpinButton(settings,group,'right-padding',_('Right padding'),0,500,undefined);

    group = addGroup(page,_('Wrong index at loadup mitigations'));
    addSpinButton(settings,group,'reposition-delay',_('Panel reposition at startup (delay in seconds)'),0,300,_('Increase this value if extension index isn\'t respected at startup'));
    addSwitch(settings,group,'reposition-on-button-press',_('Update panel position on every button press'),undefined);

    addResetButton(settings,group,_('Reset Panel settings'),[
        'show-icon','left-padding','right-padding','extension-index','extension-place','reposition-delay','reposition-on-button-press','use-album',
        'icon-desaturation','album-size','album-radius','symbolic-source-icon','icon-padding','show-output-icon'],
    [showIconDropDown,extensionPlaceDropDown],
    );

    //label page:
    page = addPreferencesPage(window,_('Label'),'document-edit-symbolic');

    group = addGroup(page,_('Behaviour'));
    addSwitch(settings,group,'auto-switch-to-most-recent',_('Switch to the most recent source automatically'),_('This option can be annoying without the use of filter lists'));
    addSwitch(settings,group,'remove-text-when-paused',_('Hide when paused'),undefined);
    addSpinButton(settings,group,'remove-text-paused-delay',_('Hide when paused delay (seconds)'),0,9999,undefined);
    addSpinButton(settings,group,'refresh-rate',_('Refresh rate (milliseconds)'),30,3000,undefined);
    addEntry(settings,group,'label-filtered-list',_('Filter segments containing'),_('Separate entries with commas, special characters will be removed.\n\nFiltered segments are text in parentheses or square brackets,\nor everything after a hyphen at the end of the field.'));

    group = addGroup(page,_('Appearance'));
    addSpinButton(settings,group,'max-string-length',_('Max string length (each field)'),1,150,undefined);
    addColorPicker(settings, group, 'font-color', _('Label Font color'), _('Default falls back to color defined by user theme'));
    addEntry(settings,group,'button-placeholder',_('Button placeholder'),_('The button placeholder is a hint for the user and can be left empty.\n\nIt appears when the label is empty and another available source is active'));
    addEntry(settings,group,'divider-string',_('Divider string (you can use spaces)'),undefined);

    const fieldOptions1 = {[_('artist')]:'xesam:artist',[_('album')]:'xesam:album',[_('title')]:'xesam:title'};
    const fieldOptions2 = {[_('artist')]:'xesam:artist',[_('album')]:'xesam:album',[_('title')]:'xesam:title',[_('none')]:''};
    const fieldOptions3 = {[_('artist')]:'xesam:artist',[_('album')]:'xesam:album',[_('title')]:'xesam:title',[_('none')]:''};
    const [firstFieldDropDown, secondFieldDropDown, lastFieldDropDown] = addTripleDropDown(settings,group,'first-field','second-field','last-field',_('Visible fields and order'),fieldOptions1,fieldOptions2,fieldOptions3,undefined);

    addResetButton(settings,group,_('Reset Label settings'),[
        'max-string-length','refresh-rate','font-color','button-placeholder','label-filtered-list','divider-string','first-field','second-field',
        'last-field','remove-text-when-paused','remove-text-paused-delay','auto-switch-to-most-recent'],[firstFieldDropDown, secondFieldDropDown, lastFieldDropDown],
    );

    //pop-up page:
    page = addPreferencesPage(window,_('Pop-up'),'media-playback-start-symbolic');

    group = addGroup(page,_('Now Playing card'));
    addSpinButton(settings,group,'card-width',_('Card width (pixels)'),360,700,undefined);
    addSwitch(settings,group,'card-show-art',_('Show album art'),undefined);
    const [cardVolumeDropDown] = addDropDown(settings,group,'card-volume',_('Volume slider'),{[_('always')]:'always',[_('other devices only')]:'remote'},_('Controls the volume where the music comes out: the output of this computer or the other device'),170);
    addSwitch(settings,group,'card-show-progress',_('Show progress bar'),_('Hidden automatically for live streams and players that don\'t report a position'));
    addSwitch(settings,group,'hide-album-if-artist',_('Hide album when identical to artist or title'),_('Applies to the panel label and the Now Playing card.\n\nUseful for YouTube and similar sources, which often report the channel name as the album, and for singles, where the album is named after the track'));

    group = addGroup(page,_('Player selection'));
    addSwitch(settings,group,'player-selector-only-multiple',_('Only show player selection with multiple players'),_('Hides the player dropdown when only one player is running'));

    group = addGroup(page,_('Other devices'));
    addEntry(settings,group,'remote-detection-players',_('Detect playback on other devices for'),_('Players that can play on a phone, speaker or TV, e.g. with Spotify Connect. Media Deck then shows a hint and scrolling changes the volume of that device.\n\nSeparate entries with commas, leave empty to turn off.'));

    addSwitch(settings,group,'volume-keys-remote',_('Volume keys and gestures control the other device'),_('While the music plays on another device, the volume keys and the volume swipe of Trackpad Gestures change its volume instead of this computer\'s. Can also be switched with the keyboard button next to the volume slider in the pop-up.'));

    addResetButton(settings,group,_('Reset Pop-up settings'),[
        'card-width','card-show-art','card-show-progress','card-volume','hide-album-if-artist','player-selector-only-multiple','remote-detection-players','volume-keys-remote'],
    [cardVolumeDropDown],
    );

    //filters page:
    page = addPreferencesPage(window,_('Filters'),'dialog-error-symbolic');

    group = addGroup(page,_('List of available MPRIS Sources'));
    const sourcesListEntry = addWideEntry(settings,group,undefined,'',_('Press the button below to update'));
    sourcesListEntry.set_text(playersToString());
    sourcesListEntry.set_editable(false);

    const updateButton = addButton(group,_('Update list of available MPRIS sources'), () => {
        sourcesListEntry.set_text(playersToString());
    });
    updateButton.set_margin_top(10);

    group = addGroup(page,_('Filters for MPRIS sources'));
    addEntry(settings,group,'mpris-sources-blacklist',_('Ignore list'),_('Separate entries with commas'));
    addEntry(settings,group,'mpris-sources-whitelist',_('Allow list'),_('Separate entries with commas'));
    addSwitch(settings,group,'use-whitelisted-sources-only',_('Ignore all sources except allowed ones'),_('This option is ignored if the allow list is empty'));
    addEntry(settings,group,'album-blacklist',_('Players excluded from using album art'),_('Separate entries with commas'));

    addResetButton(settings,group,_('Reset Filters settings'),[
        'mpris-sources-blacklist','mpris-sources-whitelist','use-whitelisted-sources-only','album-blacklist'],
    );

    //controls page:
    page = addPreferencesPage(window,_('Controls'),'input-mouse-symbolic');

    const buttonActions = {[_('open menu')]:'open-menu',[_('play/pause')]:'play-pause',[_('next track')]:'next-track',[_('previous track')]:'prev-track',[_('next player')]:'next-player',[_('open app')]:'activate-player',[_('volume mute')]:'volume-mute',[_('volume up')]:'volume-up',[_('volume down')]:'volume-down',[_('none')]:'none',
    };

    group = addGroup(page,'');
    addSwitch(settings,group,'custom-controls',_('Custom mouse and scroll actions'),_('Off: left and right click open the pop-up, scrolling does nothing'));
    const customGroups = [];

    group = addGroup(page,_('Double Click'));
    customGroups.push(group);
    addSwitch(settings,group, 'enable-double-clicks', _('Enable double clicks'), undefined);
    const doubleClickTime = addSpinButton(settings,group, 'double-click-time', _('Double click time (milliseconds)'), 1, 1000, undefined);

    group = addGroup(page,_('Mouse bindings'));
    customGroups.push(group);

    const row = new Adw.ActionRow({title: ''});
    const singleClickLabel = new Gtk.Label({ //not sure how to underline or reduce height
        label: _('Single click'),
        width_chars: 17,
    });
    row.add_suffix(singleClickLabel);
    const doubleClickLabel = new Gtk.Label({
        label: _('Double click'),
        width_chars: 17,
    });
    row.add_suffix(doubleClickLabel);
    group.add(row);

    const [leftClickDropDown, leftDoubleClickDropDown] = addDoubleDropDown(settings,group,'left-click-action','left-double-click-action',_('Left click'),buttonActions,buttonActions,undefined);
    const [middleClickDropDown, middleDoubleClickDropDown] = addDoubleDropDown(settings,group,'middle-click-action','middle-double-click-action',_('Middle click'),buttonActions,buttonActions,undefined);
    const [rightClickDropDown, rightDoubleClickDropDown] = addDoubleDropDown(settings,group,'right-click-action','right-double-click-action',_('Right click'),buttonActions,buttonActions,undefined);
    const [thumbForwardDropDown, thumbDoubleForwardDropDown] = addDoubleDropDown(settings,group,'thumb-forward-action','thumb-double-forward-action',_('Thumb-tip button'),buttonActions,buttonActions,undefined);
    const [thumbBackwardDropDown, thumbDoubleBackwardDropDown] = addDoubleDropDown(settings,group,'thumb-backward-action','thumb-double-backward-action',_('Inner-thumb button'),buttonActions,buttonActions,undefined);

    group = addGroup(page,'');
    customGroups.push(group);
    const [scrollDropDown] = addDropDown(settings,group,'scroll-action',_('Scroll up/down'),{[_('volume control')]:'volume-controls',[_('track change')]:'track-change' ,[_('none')]:'none'},undefined,140);
    const scrollSpin = addSpinButton(settings,group,'scroll-delay',_('Scroll Delay (milliseconds)'),30,3000,_('Defines the minimum time between consecutive track changes.\n\nIncrease the value if scrolls are found to generate multiple skips.\nDecrease value to allow faster consecutive skips.'));

    const bindSensitive = () => { scrollSpin.set_sensitive((scrollDropDown.get_selected() === 1)); };
    scrollDropDown.connect('notify::selected-item', bindSensitive);
    bindSensitive();

    group = addGroup(page,_('Behaviour'));
    customGroups.push(group);
    const [volumeControlDropDown] = addDropDown(settings,group,'volume-control-scheme',_('Volume control scheme'),{[_('application')]:'application',[_('global')]:'global'},undefined,140);

    addResetButton(settings,group,_('Reset Controls settings'),[
        'custom-controls','enable-double-clicks','double-click-time','left-click-action','left-double-click-action','middle-click-action','middle-double-click-action',
        'right-click-action','right-double-click-action','scroll-action','thumb-forward-action','thumb-double-forward-action','thumb-backward-action',
        'thumb-double-backward-action','scroll-delay','volume-control-scheme'],[leftClickDropDown, leftDoubleClickDropDown,middleClickDropDown, middleDoubleClickDropDown,
        rightClickDropDown, rightDoubleClickDropDown,thumbForwardDropDown, thumbDoubleForwardDropDown,thumbBackwardDropDown, thumbDoubleBackwardDropDown,
        scrollDropDown,volumeControlDropDown],
    );

    [doubleClickTime, doubleClickLabel, leftDoubleClickDropDown, middleDoubleClickDropDown, rightDoubleClickDropDown, thumbDoubleForwardDropDown, thumbDoubleBackwardDropDown]
        .forEach(el => bindEnabled(settings, 'enable-double-clicks', el));
    customGroups.forEach(g => bindEnabled(settings, 'custom-controls', g));
}

// Adwaita "design" and "structure" functions

function addPreferencesPage(window,name,icon){
    const thisPage = new Adw.PreferencesPage({
        name: name,
        title: name,
        icon_name: icon,
    });
    window.add(thisPage);
    return thisPage;
}

function addGroup(page,title){
    const thisGroup = new Adw.PreferencesGroup({title: title});
    page.add(thisGroup);
    return thisGroup;
}

// Adwaita 'Row' functions, they add a row to the target group with the widget(s) specified

function addSpinButton(settings,group,setting,labelstring,lower,upper,labeltooltip){
    const row = buildActionRow(labelstring,labeltooltip);

    const thisResetButton = buildResetButton(settings,setting);

    const thisSpinButton = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({
            lower: lower,
            upper: upper,
            step_increment: 1,
        }),
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        visible: true,
    });
    settings.bind(setting,thisSpinButton,'value',Gio.SettingsBindFlags.DEFAULT);

    row.add_suffix(thisResetButton);
    row.add_suffix(thisSpinButton);

    thisSpinButton.connect('changed',() => {
        if (thisSpinButton.text === settings.get_default_value(setting).print(true))
            thisResetButton.set_visible(false);
        else
            thisResetButton.set_visible(true);
    });

    group.add(row);
    return row;
}

function addDropDownsList(settings,group, settingsList, labelstring, optionsList, labeltooltip,width){
    const row = buildActionRow(labelstring,labeltooltip);

    const thisDropDownList = [];//keep list of all dropDowns created (required for reset button generation/visibility)
    for (let i = 0; i < settingsList.length; i++)//generate dropdown for each setting
        thisDropDownList.push(buildDropDown(settings,settingsList[i],optionsList[i],width));

    //generate reset button (single button for all drop downs)
    const thisResetButton = buildDropDownResetButton(settings,settingsList,thisDropDownList,optionsList);
    row.add_suffix(thisResetButton);

    for (let i = 0; i < thisDropDownList.length; i++) {
        thisDropDownList[i].connect('notify::selected-item', () => {
            settings.set_string(settingsList[i],Object.values(optionsList[i])[thisDropDownList[i].get_selected()]);
            //set reset button visibility to true if any of the settings is different from default
            const setVisible = setDropDownResetVisibility(settings,settingsList,thisDropDownList,optionsList);
            thisResetButton.set_visible(setVisible);
        });
        row.add_suffix(thisDropDownList[i]);
    }

    group.add(row);
    return thisDropDownList;
}

function addDropDown(settings,group,setting,labelstring,options,labeltooltip,width=105){
    return addDropDownsList(settings,group, [setting], labelstring, [options], labeltooltip,width);
}

function addDoubleDropDown(settings,group,setting1,setting2,labelstring,options1,options2,labeltooltip,width=135){
    return addDropDownsList(settings,group, [setting1,setting2], labelstring, [options1,options2], labeltooltip,width);
}

function addTripleDropDown(settings,group,setting1,setting2,setting3,labelstring,options1,options2,options3,labeltooltip,width=81){
    return addDropDownsList(settings,group, [setting1,setting2,setting3], labelstring, [options1,options2,options3], labeltooltip,width);
}

function addSwitch(settings,group,setting,labelstring,labeltooltip){
    const row = buildActionRow(labelstring,labeltooltip);

    const thisResetButton = buildResetButton(settings,setting);
    row.add_suffix(thisResetButton);

    const thisSwitch = new Gtk.Switch({
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        visible: true,
    });
    settings.bind(setting,thisSwitch,'active',Gio.SettingsBindFlags.DEFAULT);
    row.add_suffix(thisSwitch);

    thisSwitch.connect('notify::active',() => {
        if (thisSwitch.state === (settings.get_default_value(setting).print(true) === 'true'))
            thisResetButton.set_visible(false);
        else
            thisResetButton.set_visible(true);
    });

    group.add(row);
}

function addEntry(settings,group,setting,labelstring,labeltooltip){
    const row = buildActionRow(labelstring,labeltooltip);

    const thisResetButton = buildResetButton(settings,setting);
    row.add_suffix(thisResetButton);

    const thisEntry = new Gtk.Entry({
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        width_request: 200,
        visible: true,
    });
    settings.bind(setting,thisEntry,'text',Gio.SettingsBindFlags.DEFAULT);
    row.add_suffix(thisEntry);

    thisEntry.connect('changed',() => {
        if (thisEntry.text === settings.get_default_value(setting).print(true).replaceAll('\'', ''))
            thisResetButton.set_visible(false);
        else
            thisResetButton.set_visible(true);
    });

    group.add(row);
}

function addColorPicker(settings, group, setting, labelstring, labeltooltip) {
    const row = buildActionRow(labelstring, labeltooltip);

    const thisColorButton = new Gtk.ColorButton({
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
        // #width_request: 200,
        visible: true,
    });

    const thisResetButton = buildColorResetButton(settings, setting, thisColorButton);
    row.add_suffix(thisResetButton);

    // bind/connect setting change to trigger update in button color
    settings.connect('changed::'+setting, () => {
        const rgba = new Gdk.RGBA();
        rgba.parse(settings.get_string(setting));
        thisColorButton.set_rgba(rgba);

        if (settings.get_string(setting) === settings.get_default_value(setting).print(true).replaceAll('\'', ''))
            thisResetButton.set_visible(false);
        else
            thisResetButton.set_visible(true);
    });


    row.add_suffix(thisColorButton);

    // link items required to be able to reset using reset button
    thisColorButton._resetButton = thisResetButton;

    const rgba = new Gdk.RGBA();
    rgba.parse(settings.get_string(setting));
    thisColorButton.set_rgba(rgba);

    thisColorButton.connect('color-set', () => { //save selected colour as string
        const colorRGB = thisColorButton.get_rgba().to_string();
        settings.set_string(setting, colorRGB);
    });

    group.add(row);
}

function addWideEntry(settings,group,setting,placeholder,labeltooltip){
    const thisEntry = new Gtk.Entry({
        visible: true,
        secondary_icon_name: '',
        secondary_icon_tooltip_text: _('Reset to Default'),
    });
    if ( labeltooltip )
        thisEntry.set_tooltip_text(labeltooltip);

    if (setting){
        settings.bind(setting,thisEntry,'text',Gio.SettingsBindFlags.DEFAULT);
        thisEntry.connect('icon-press',() => {
            thisEntry.set_icon_from_icon_name(1,'');
            settings.reset(setting);
        });

        thisEntry.connect('changed',() => {
            if (settings.get_string(setting)) //default for WideEntry is to be empty
                thisEntry.set_icon_from_icon_name(1,'edit-clear-symbolic');
            else
                thisEntry.set_icon_from_icon_name(1,'');
        });

        if (settings.get_string(setting))
            thisEntry.set_icon_from_icon_name(1,'edit-clear-symbolic');
    }

    thisEntry.set_placeholder_text(placeholder);
    group.add(thisEntry);

    return thisEntry;
}

function addResetButton(settings,group,labelstring,options,dropDowns){
    const thisButton = buildButton(labelstring, () => {
        options.forEach(option => {
            settings.reset(option);
        });
        if (dropDowns){
            dropDowns.forEach(dropDown => {
                dropDown.set_selected(dropDown._defaultValueIndex);
            });
        }
    });

    group.add(thisButton);

    return thisButton;
}

function addButton(group,labelstring,callback){
    const thisButton = buildButton(labelstring,callback);
    group.add(thisButton);
    return thisButton;
}

// 'build' functions, they build "generic" widgets of the specified type and returns it

function buildActionRow(labelstring,labeltooltip){
    const row = new Adw.ActionRow({title: labelstring});
    if ( labeltooltip ){
        if (labeltooltip.length>70){ //could make every tooltip a button if preferred
            const thisInfoButton = buildInfoButton(labeltooltip);
            row.add_suffix(thisInfoButton);
        }
        else
            row.subtitle = labeltooltip;
    }

    return row;
}

function buildInfoButton(labeltooltip){
    const thisInfoButton = new Gtk.MenuButton({
        valign: Gtk.Align.CENTER,
        icon_name: 'dialog-information-symbolic',
        visible: true,
    });
    thisInfoButton.add_css_class('flat');
    // thisInfoButton.add_css_class('circular');
    const thisPopover = new Gtk.Popover();
    const thisLabel = new Gtk.Label({
        label: labeltooltip,
    });
    thisPopover.set_child(thisLabel);
    thisInfoButton.set_popover(thisPopover);

    return thisInfoButton;
}

function buildResetButton(settings,setting){
    const thisResetButton = new Gtk.Button({
        valign: Gtk.Align.CENTER,
        icon_name: 'edit-clear-symbolic-rtl',
        visible: false,
    });

    //hide if matches default setting
    if (settings.get_value(setting).print(true) !== settings.get_default_value(setting).print(true))
        thisResetButton.set_visible(true);

    thisResetButton.add_css_class('flat');
    thisResetButton.set_tooltip_text(_('Reset to Default'));

    thisResetButton.connect('clicked',() => {settings.reset(setting);});

    return thisResetButton;
}

function buildColorResetButton(settings,setting) {
    const thisResetButton = new Gtk.Button({
        valign: Gtk.Align.CENTER,
        icon_name: 'edit-clear-symbolic-rtl',
        visible: false,
    });

    //hide if matches default setting
    if (settings.get_value(setting).print(true) !== settings.get_default_value(setting).print(true))
        thisResetButton.set_visible(true);

    thisResetButton.add_css_class('flat');
    thisResetButton.set_tooltip_text(_('Reset to Default'));

    thisResetButton.connect('clicked', () => {settings.reset(setting);});

    return thisResetButton;
}

function buildDropDown(settings,setting,options,width){
    const thisDropDown = new Gtk.DropDown({
        model: Gtk.StringList.new(Object.keys(options)),
        selected: Object.values(options).indexOf(settings.get_string(setting)),
        valign: Gtk.Align.CENTER,
        halign: Gtk.Align.END,
    });

    thisDropDown._defaultValueIndex = Object.values(options).indexOf(settings.get_default_value(setting).get_string()[0]);

    if (width)
        thisDropDown.set_size_request(width,-1);

    return thisDropDown;
}

function buildDropDownResetButton(settings,setting,dropDown,options){
    const thisResetButton = new Gtk.Button({
        valign: Gtk.Align.CENTER,
        icon_name: 'edit-clear-symbolic-rtl',
        visible: false,
    });

    //hide if default setting
    setting.forEach(item => {
        if (settings.get_value(item).print(true) !== settings.get_default_value(item).print(true))
            thisResetButton.set_visible(true);
    });

    thisResetButton.add_css_class('flat');
    thisResetButton.set_tooltip_text(_('Reset to Default'));

    thisResetButton.connect('clicked',() => {
		 for (let i = 0; i < setting.length; i++) {
            settings.reset(setting[i]);
            dropDown[i].set_selected(Object.values(options[i]).indexOf(settings.get_string(setting[i])));
        }
    });

    return thisResetButton;
}

function buildButton(labelstring,callback){
    const button = new Gtk.Button({
        label: labelstring,
        margin_top: 30,
        visible: true,
    });
    button.connect('clicked',callback);

    return button;
}

// helper functions

function setDropDownResetVisibility(settings,settingsList,thisDropDownList,optionsList){ //show reset button if any of the values is different from default
    let setVisible = false;
    for (let i = 0; i < thisDropDownList.length; i++) {
        const thisDropDownValue = Object.values(optionsList[i])[thisDropDownList[i].get_selected()];
        if (thisDropDownValue !== settings.get_default_value(settingsList[i]).print(true).replaceAll('\'', ''))
            setVisible = true;
    }
    return setVisible;
}

function bindEnabled(settings, setting, element) {
    settings.bind(setting, element, 'sensitive', Gio.SettingsBindFlags.GET);
}

// specific job/usage functions

function playersToString(){
    const dBusInterface = `
		<node>
			<interface name="org.freedesktop.DBus">
				<method name="ListNames">
					<arg direction="out" type="as"/>
				</method>
			</interface>
		</node>`;

    const entryInterface = `
		<node>
			<interface name="org.mpris.MediaPlayer2">
				<property name="Identity" type="s" access="read"/>
			</interface>
		</node>`;

    const dBusProxyWrapper = Gio.DBusProxy.makeProxyWrapper(dBusInterface);
    const dBusProxy = dBusProxyWrapper(Gio.DBus.session,'org.freedesktop.DBus','/org/freedesktop/DBus');

    let list;
    try {
        list = dBusProxy.ListNamesSync()[0];
    } catch {
        return '';	// no session bus (e.g. in tests)
    }
    list = list.filter(element => element.startsWith('org.mpris.MediaPlayer2'));

    const entryWrapper = Gio.DBusProxy.makeProxyWrapper(entryInterface);

    const newList = [];
    list.forEach(element => {
        const entryProxy = entryWrapper(Gio.DBus.session,element,'/org/mpris/MediaPlayer2');
        const identity = entryProxy.Identity;
        newList.push(identity);
    });

    return newList.toString();
}

