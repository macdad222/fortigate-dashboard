/**
 * Tool Adapter - Converts tool declarations between provider-specific formats
 */

import { ToolDeclaration, ToolParameterProperty, VoiceProvider } from './base-types';

/**
 * Convert internal tool declarations to Gemini format.
 * includeBehavior must only be set for models with asynchronous function
 * calling (Gemini 4 Live); older Live models reject the field.
 */
export function toGeminiTools(tools: ToolDeclaration[], options: { includeBehavior?: boolean } = {}): any[] {
  const typeMap: Record<string, string> = {
    'string': 'STRING',
    'number': 'NUMBER',
    'boolean': 'BOOLEAN',
    'array': 'ARRAY',
    'object': 'OBJECT',
  };

  return tools.map(tool => {
    const behavior = options.includeBehavior && tool.behavior ? { behavior: tool.behavior } : {};
    const propEntries = Object.entries(tool.parameters.properties);
    // Omit parameters entirely when there are no properties — Gemini 3.1 is
    // strict and rejects empty parameters objects.
    if (propEntries.length === 0) {
      return { name: tool.name, description: tool.description, ...behavior };
    }
    return {
      name: tool.name,
      description: tool.description,
      ...behavior,
      parameters: {
        type: typeMap['object'],
        properties: Object.fromEntries(
          propEntries.map(([key, prop]) => [
            key,
            {
              type: typeMap[prop.type] || 'STRING',
              description: prop.description,
              ...(prop.enum ? { enum: prop.enum } : {}),
            },
          ])
        ),
        ...(tool.parameters.required.length > 0
          ? { required: tool.parameters.required }
          : {}),
      },
    };
  });
}

/**
 * Convert internal tool declarations to Grok format
 * Grok uses a similar format to OpenAI
 */
export function toGrokTools(tools: ToolDeclaration[]): any[] {
  return tools.map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(tool.parameters.properties).map(([key, prop]) => [
            key,
            {
              type: prop.type,
              description: prop.description,
              ...(prop.enum ? { enum: prop.enum } : {}),
            },
          ])
        ),
        required: tool.parameters.required,
      },
    },
  }));
}

/**
 * Convert internal tool declarations to OpenAI Realtime format
 */
export function toOpenAITools(tools: ToolDeclaration[]): any[] {
  return tools.map(tool => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(tool.parameters.properties).map(([key, prop]) => [
          key,
          {
            type: prop.type,
            description: prop.description,
            ...(prop.enum ? { enum: prop.enum } : {}),
          },
        ])
      ),
      required: tool.parameters.required,
    },
  }));
}

/**
 * Convert tools to provider-specific format
 */
export function convertToolsForProvider(tools: ToolDeclaration[], provider: VoiceProvider): any[] {
  switch (provider) {
    case 'gemini':
      return toGeminiTools(tools);
    case 'grok':
      return toGrokTools(tools);
    case 'openai':
      return toOpenAITools(tools);
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

/**
 * Convert the existing Gemini-format tools to our internal format
 * This is used to migrate the existing voiceAgentTools
 */
export function fromGeminiTools(geminiTools: any[]): ToolDeclaration[] {
  const typeMap: Record<string, ToolParameterProperty['type']> = {
    'STRING': 'string',
    'NUMBER': 'number',
    'BOOLEAN': 'boolean',
    'ARRAY': 'array',
    'OBJECT': 'object',
  };

  return geminiTools.map(tool => ({
    name: tool.name,
    description: tool.description,
    parameters: {
      type: 'object' as const,
      properties: Object.fromEntries(
        Object.entries(tool.parameters?.properties || {}).map(([key, prop]: [string, any]) => [
          key,
          {
            type: typeMap[prop.type] || 'string',
            description: prop.description,
            ...(prop.enum ? { enum: prop.enum } : {}),
          },
        ])
      ),
      required: tool.parameters?.required || [],
    },
  }));
}
