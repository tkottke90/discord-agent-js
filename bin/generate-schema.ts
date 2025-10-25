/**
 * 
 * Generate Schema Script
 * ======================
 * 
 * This will generate a new JSON schema file for the configuration
 * files in this project.
 * 
 */
import fs from 'node:fs';
import path from 'node:path';
import { FullConfigSchema } from '../src/interfaces/config'
import * as z from "zod";

function findOrCreate(input: string, value?: string) {
  const statusPrefix = 'FindOrCreate: '
  process.stdout.write(statusPrefix + 'CHECKING\r');

  // If it exists we just simply return
  if (fs.existsSync(input)) {
    console.log(statusPrefix + 'EXISTS\n');
    return;
  }

  // Otherwise we need to create it.  To make sure
  // the directory we are targeting exists.  This is
  // the same regardless of if we are building a file
  // or a dir
  const dirname = path.dirname(input);
  process.stdout.write(statusPrefix + 'CREATING PARENT DIRECTORY\r');
  fs.mkdirSync(dirname, { recursive: true })

  // If a value is passed we are creating a file
  if (value !== undefined) {

    // Create the file 
    process.stdout.write(statusPrefix + 'CREATING FILE\r');
    fs.writeFileSync(input, value, { encoding: 'utf-8' })

  } else {
    process.stdout.write(statusPrefix + 'CREATING DIRECTORY\r');
  }
  console.log(statusPrefix + 'CREATED\n')
}

const settingsFile = path.resolve(import.meta.dirname, '..', '.vscode', 'settings.json');
const schemaFile = path.resolve(import.meta.dirname, '..', 'config', 'schema.json')

// Update Settings File
console.log(' Update Settings ')
console.log('=================\n')
console.log('Path: ' + settingsFile + '\n');

findOrCreate(settingsFile, '{}');
const settings = await import(settingsFile);

const schemas = settings["json.schemas"] ?? [];
const existing = schemas.find((schema: Record<string, any>) => schema.url === './config/schema.json')

const settingCheck = 'VSCode Setting: '
process.stdout.write(settingCheck + 'CHECKING\r');

if (!existing) {
  process.stdout.write(settingCheck + 'ADDING CONFIG\r');

  fs.writeFileSync(
    settingsFile,
    JSON.stringify({
      ...settings,
      "json.schemas": [
        ...schemas,
        {
          "fileMatch": [
            "config/*.json",
            "!config/schema.json"
          ],
          "url": "./config/schema.json"
        }
      ]
    }, null, 2),
    'utf-8'
  )
}

console.log(settingCheck + 'DONE\n');

// Update the Schema file
console.log(' Update Config ')
console.log('===============\n')
console.log('Path: ' + schemaFile + '\n');
findOrCreate(schemaFile, '{}');
const schema = z.toJSONSchema(FullConfigSchema);
fs.writeFileSync(
  schemaFile,
  JSON.stringify({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Discord Agent Configuration',
    description: 'Configuration schema for the Discord Agent application',
    ...schema
  }, null, 2),
  'utf-8'
)

