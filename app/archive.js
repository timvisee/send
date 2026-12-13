import { blobStream, concatStream } from './streams';

const DEFAULT_NAME_PREFIX = 'Send-Archive';
const DEFAULT_NAME_TEMPLATE = '{prefix}';

// Characters that are not allowed in file names on common platforms
// eslint-disable-next-line no-control-regex
const UNSAFE_NAME_CHARS = /[<>:"/\\|?*\x00-\x1f]+/g;

function sanitizeName(name) {
  return String(name || '')
    .replace(UNSAFE_NAME_CHARS, '_')
    .trim();
}

function isDupe(newFile, array) {
  for (const file of array) {
    if (
      newFile.name === file.name &&
      newFile.size === file.size &&
      newFile.lastModified === file.lastModified
    ) {
      return true;
    }
  }
  return false;
}

export default class Archive {
  constructor(
    files = [],
    defaultTimeLimit = 86400,
    defaultDownloadLimit = 1,
    namePrefix = DEFAULT_NAME_PREFIX,
    nameTemplate = DEFAULT_NAME_TEMPLATE
  ) {
    this.files = Array.from(files);
    this.defaultTimeLimit = defaultTimeLimit;
    this.defaultDownloadLimit = defaultDownloadLimit;
    this.timeLimit = defaultTimeLimit;
    this.dlimit = defaultDownloadLimit;
    this.password = null;
    this.namePrefix = namePrefix;
    this.nameTemplate = nameTemplate;
    this.createdAt = new Date();
  }

  get name() {
    if (this.files.length <= 1) {
      return this.files[0].name;
    }
    return this._renderArchiveName();
  }

  _renderArchiveName() {
    const pad = n => String(n).padStart(2, '0');
    const d = this.createdAt;
    const yyyy = String(d.getFullYear());
    const yy = yyyy.slice(-2);
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    const ss = pad(d.getSeconds());
    const date = `${yyyy}-${mm}-${dd}`;
    const datetime = `${date}-${hh}${mi}`;
    const firstName = this.files[0] ? this.files[0].name : '';
    const firstBase = firstName.replace(/\.[^./\\]+$/, '');
    const filename = sanitizeName(firstBase) || 'file';
    const tokens = {
      prefix: this.namePrefix,
      datetime,
      date,
      filename,
      yyyy,
      yy,
      mm,
      dd,
      hh,
      mi,
      ss
    };
    const rendered = (
      this.nameTemplate || DEFAULT_NAME_TEMPLATE
    ).replace(/\{(\w+)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match
    );
    const cleaned =
      sanitizeName(rendered) ||
      sanitizeName(this.namePrefix) ||
      DEFAULT_NAME_PREFIX;
    return cleaned.toLowerCase().endsWith('.zip') ? cleaned : `${cleaned}.zip`;
  }

  get type() {
    return this.files.length > 1 ? 'send-archive' : this.files[0].type;
  }

  get size() {
    return this.files.reduce((total, file) => total + file.size, 0);
  }

  get numFiles() {
    return this.files.length;
  }

  get manifest() {
    return {
      files: this.files.map(file => ({
        name: file.name,
        size: file.size,
        type: file.type
      }))
    };
  }

  get stream() {
    return concatStream(this.files.map(file => blobStream(file)));
  }

  addFiles(files, maxSize, maxFiles) {
    if (this.files.length + files.length > maxFiles) {
      throw new Error('tooManyFiles');
    }
    const newFiles = files.filter(
      file => file.size > 0 && !isDupe(file, this.files)
    );
    const newSize = newFiles.reduce((total, file) => total + file.size, 0);
    if (this.size + newSize > maxSize) {
      throw new Error('fileTooBig');
    }
    // Timestamp the archive name when the first files are added, not when the
    // page was loaded
    if (this.files.length === 0 && newFiles.length > 0) {
      this.createdAt = new Date();
    }
    this.files = this.files.concat(newFiles);
    return true;
  }

  remove(file) {
    const index = this.files.indexOf(file);
    if (index > -1) {
      this.files.splice(index, 1);
    }
  }

  clear() {
    this.files = [];
    this.dlimit = this.defaultDownloadLimit;
    this.timeLimit = this.defaultTimeLimit;
    this.password = null;
    this.createdAt = new Date();
  }
}
