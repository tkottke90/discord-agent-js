import { convertXML } from 'simple-xml-to-json';








export function parseXML(xmlStr: string) {
  const { scxml } = convertXML(xmlStr);

  if (!scxml) {
    throw new Error('Invalid Format: Root Element must be <scxml>');
  }

  if (!scxml.initial) {
    throw new Error('Invalid Input: Root element must have `initial` state');
  }


  
}