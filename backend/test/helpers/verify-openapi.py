import json,sys,yaml
from pathlib import Path
from jsonschema import Draft202012Validator,RefResolver,FormatChecker
spec=yaml.safe_load(Path('../docs/openapi.yaml').read_text(encoding='utf-8'))
def resolve(value):
 while '$ref' in value:
  ref=value['$ref']; assert ref.startswith('#/'); value=spec
  for segment in ref[2:].split('/'):value=value[segment]
 return value
failures=[]
for index,item in enumerate(json.load(sys.stdin)):
 operation=spec['paths'][item['path']][item['method']]
 response=resolve(operation['responses'].get(str(item['status']),operation['responses'].get('default',{})))
 if item['status']==204:continue
 schema=response.get('content',{}).get('application/json',{}).get('schema')
 if not schema:failures.append(f'{index}: missing response schema');continue
 validator=Draft202012Validator(schema,resolver=RefResolver.from_schema(spec),format_checker=FormatChecker())
 for error in validator.iter_errors(item['body']):failures.append(f'{index}: schema violation at '+'.'.join(map(str,error.absolute_path))+f' ({error.message})')
if failures:print('\n'.join(failures));sys.exit(1)
print(f'{len(sys.argv)} invocation: all response samples satisfy documented schemas')
