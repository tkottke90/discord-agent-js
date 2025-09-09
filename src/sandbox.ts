import { Logger } from "./utils/logging.js";
import SimpleXML from 'simple-xml-to-json';
import { DataModel, DataModelNode } from "./statechart/types/root.nodes.js";
import { FinalNode, StateNode } from "./statechart/types/state.js";
import { Node } from './statechart/types/base.js';

const temp = `
<?xml version="1.0" encoding="us-ascii"?>
<scxml
  initial="main"
>
  <datamodel>
    <data id="message">This is a test message</data>
    <data id="tokens" type="number"></data>
  </datamodel>

  <state id="main">
    <transition event="*" target="send:channel"></transition>
  </state>

  <final id="send:channel"></final>
</scxml>
`

function evaluateNode(node: Node) {
  for (const key in node) {
    switch(key) {
      case 'data': {

        break;
      }
      case 'datamodel': {
        const { success, data } = DataModelNode.safeParse(node)

        debugger;
        break;
      }
      case 'final': {

        break;
      }
      case 'state': {

        break;
      }
    }
  }

}

function createGraph() {
  const { scxml } = SimpleXML.convertXML(temp) as {
    scxml: {
      initial: string,
      children: Array<DataModel | FinalNode | StateNode>
    }
  };

  // TODO: Add Checks

  scxml.children.forEach(child => {
    evaluateNode(child);
    // debugger;
  });


}


export async function Sandbox() {
  const logger = new Logger('Sandbox');
  logger.info('Started Sandbox');
  
  const graph = createGraph();


}