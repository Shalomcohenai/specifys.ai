/**
 * Spec 2.0 document shapes (JSDoc-only; no runtime exports required).
 *
 * @typedef {Object} SpecV2Brief
 * @property {string} vision
 * @property {string} targetUsers
 * @property {string} coreValue
 * @property {string[]} constraints
 * @property {string[]} successMetrics
 *
 * @typedef {Object} WireframeComponent
 * @property {string} id
 * @property {'header'|'sidebar'|'card'|'table'|'form'|'cta'|string} type
 * @property {string} label
 * @property {string[]} [requirementIds]
 *
 * @typedef {Object} WireframeStatePayload
 * @property {string|null} [banner]
 * @property {number} [rows]
 * @property {string|null} [cta]
 *
 * @typedef {Object} ScreenWireframe
 * @property {string} layout
 * @property {WireframeComponent[]} components
 * @property {Record<'default'|'loading'|'empty'|'error', WireframeStatePayload>} states
 *
 * @typedef {Object} SpecV2Screen
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string[]} requirementIds
 * @property {string[]} [apiIds]
 * @property {string[]} [taskIds]
 * @property {string[]} userFlowNextIds
 * @property {{x:number,y:number}} [position]
 * @property {ScreenWireframe} wireframe
 *
 * @typedef {Object} SpecV2Requirement
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {'draft'|'approved'|'in_dev'|'done'|'verified'} status
 * @property {string[]} acceptanceCriteria
 * @property {string[]} screenIds
 * @property {string[]} apiIds
 * @property {string[]} taskIds
 *
 * @typedef {Object} SpecV2Api
 * @property {string} id
 * @property {string} method
 * @property {string} path
 * @property {string} auth
 * @property {string} [summary]
 * @property {object} requestSchema
 * @property {object} responseSchema
 * @property {string[]} requirementIds
 *
 * @typedef {Object} SpecV2Task
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {'todo'|'in_progress'|'done'} status
 * @property {string[]} requirementIds
 * @property {string} agentBrief
 *
 * @typedef {Object} SpecV2Document
 * @property {string} id
 * @property {string} title
 * @property {string} version
 * @property {boolean} legacyAvailable
 * @property {boolean} upgraded
 * @property {SpecV2Brief} brief
 * @property {SpecV2Screen[]} screens
 * @property {SpecV2Requirement[]} requirements
 * @property {{nodes: Array<{id:string,label:string,type:string}>, edges: Array<{id:string,from:string,to:string,label?:string}>}} architecture
 * @property {Array<{id:string,name:string,fields:Array<{name:string,type:string,required:boolean}>,relations:Array<{to:string,type:string,label:string}>}>} dataModels
 * @property {SpecV2Api[]} apis
 * @property {SpecV2Task[]} tasks
 * @property {object|null} goToMarket
 */

export {};
