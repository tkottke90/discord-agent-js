import { Console } from 'node:console';

export class Logger extends Console {
  constructor(private name: string = '') {
    super(process.stdout, process.stderr, false);
  }

  createChildLogger(childName: string) {
    return new Logger(`${this.name}.${childName}`)
  }

  info(message?: unknown, ...optionalParams: unknown[]) {
    this.call('info', message, ...optionalParams);
  }

  log(message?: unknown, ...optionalParams: unknown[]) {
    this.call('log', message, ...optionalParams);
  }

  warn(message?: unknown, ...optionalParams: unknown[]) {
    this.call('warn', message, ...optionalParams);
  }

  error(message?: unknown, ...optionalParams: unknown[]) {
    this.call('error', message, ...optionalParams);
  }

  debug(message?: unknown, ...optionalParams: unknown[]) {
    this.call('debug', message, ...optionalParams);
  }

  private call(
    method: keyof Pick<Console, 'info' | 'log' | 'warn' | 'error' | 'debug'>,
    message: unknown,
    ...optionalParams: unknown[]
  ) {
    let output = message;

    // Prepends the logger name
    output = this.addTag(this.name, message);

    // Prepends the thread tag if one is set
    output = this.getThreadTag(output);
    
    // Prepends the method
    output = this.addTag(
      `${method.toUpperCase()}     `.slice(0, 5),
      output,
    );

    // Prepends the timestamp tag
    output = this.addTag(
      new Date().toISOString(),
      output,
    );

    super[method](output, ...optionalParams);
  }

  private addTag(name: string, message: unknown) {
    if (this.name) {
      return `[${name}] ${message}`;
    }
    return message;
  }

  private getThreadTag(message: unknown) {
    if ('threadTag' in global) {
      const tag = `${global.threadTag}`;
      return this.addTag(tag, message);
    }

    return this.addTag('Main', message);
  }
}
