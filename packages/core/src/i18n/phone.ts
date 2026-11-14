/**
 * Wording for the Android app: the messages that say "this computer" on the
 * desktop say "this phone" there. setDevice('phone') overlays them; every key is
 * also in en.ts, with the same placeholders (i18n.test.ts).
 */
import type { Locale } from '../api/types';
import type { Message, MessageKey } from './index';

export const phone: Record<Locale, Partial<Record<MessageKey, Message>>> = {
  en: {
    'start.tagline': 'Play and organize the music files you own. They stay right where they are on your phone.',
    'auth.loginSub': 'Log in to see your library on this phone.',
    'auth.stay90': "You'll stay signed in on this phone for 90 days.",
    'songs.localOnly': { one: '{n} only on this phone', other: '{n} only on this phone' },
    'add.empty': 'Pick music files from this phone to upload them.',
    'delete.titleLocal': 'Delete “{name}” from this phone?',
    'playlist.addFiles': 'Add files from this phone…',
    'state.noSongsBody': 'Add music files from this phone to start your library.',
    'reason.source_changed': 'the file changed on this phone',
    'menu.cancelQueuedSub': 'It stays on this phone',
    'add.desktopEmpty': 'Pick music files or a folder on this phone. Nothing is copied: songs stay where they are.',
    'add.syncNoteOff': 'The songs stay only on this phone.',
    'settings.local': 'SONGS ON THIS PHONE',
    'settings.offline': 'Offline · songs on this phone still play',
    'update.canPlay': 'Play everything already on this phone',
    'update.canLocal': 'Add and edit songs that are only on this phone',
    'scope.body.library': 'Songs only on this phone go to your cloud library, so all your devices have them. Songs you add later sync automatically.',
    'scope.body.playlist': 'Songs in this playlist that are only on this phone go to your cloud library. Songs added to it later sync automatically.',
    'scope.body.group': "Songs in this group's playlists that are only on this phone go to your cloud library. Songs added later sync automatically.",
    'logout.remove': 'Log out and remove from this phone',
    'profile.removeSub': "Also deletes this phone's songs and data for this account",
  },
  'pt-BR': {
    'start.tagline': 'Toque e organize as músicas que são suas. Os arquivos ficam onde estão no seu celular.',
    'auth.loginSub': 'Entre para ver sua biblioteca neste celular.',
    'auth.stay90': 'Você fica conectado neste celular por 90 dias.',
    'songs.localOnly': { one: '{n} só neste celular', other: '{n} só neste celular' },
    'add.empty': 'Escolha arquivos de música deste celular para enviá-los.',
    'delete.titleLocal': 'Apagar “{name}” deste celular?',
    'playlist.addFiles': 'Adicionar arquivos deste celular…',
    'state.noSongsBody': 'Adicione arquivos de música deste celular para começar sua biblioteca.',
    'reason.source_changed': 'o arquivo mudou neste celular',
    'menu.cancelQueuedSub': 'Ela continua neste celular',
    'add.desktopEmpty': 'Escolha arquivos de música ou uma pasta neste celular. Nada é copiado: as músicas ficam onde estão.',
    'add.syncNoteOff': 'As músicas ficam só neste celular.',
    'settings.local': 'MÚSICAS NESTE CELULAR',
    'settings.offline': 'Offline · as músicas deste celular continuam tocando',
    'update.canPlay': 'Tocar tudo o que já está neste celular',
    'update.canLocal': 'Adicionar e editar músicas que estão só neste celular',
    'scope.body.library': 'As músicas que estão só neste celular vão para sua biblioteca na nuvem, para que todos os seus dispositivos as tenham. Músicas adicionadas depois sincronizam automaticamente.',
    'scope.body.playlist': 'As músicas desta playlist que estão só neste celular vão para sua biblioteca na nuvem. Músicas adicionadas depois sincronizam automaticamente.',
    'scope.body.group': 'As músicas das playlists deste grupo que estão só neste celular vão para sua biblioteca na nuvem. Músicas adicionadas depois sincronizam automaticamente.',
    'logout.remove': 'Sair e remover deste celular',
    'profile.removeSub': 'Também apaga as músicas e os dados desta conta neste celular',
  },
};
