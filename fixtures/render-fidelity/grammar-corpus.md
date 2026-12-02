# Grammar corpus

One fence per grammar key the highlighter ships.

```typescript
const value: string = "hi";
function greet() {
  return value + 42; // note
}
```

```tsx
export const App = () => <div className="box">hi</div>;
```

```javascript
const list = [1, 2];
console.log(list.length);
```

```jsx
const View = () => <span title="x">hi</span>;
```

```json
{ "a": 1, "b": true }
```

```bash
echo "hi" > out.txt
```

```markdown
# Title

A [link](https://example.com).
```

```lua
local value = 42
local function greet(name)
  return "hi " .. name -- note
end
```

```yaml
name: build
steps:
  - run: echo hi
```

```html
<div class="box"><a href="#">hi</a></div>
```

```css
.box {
  color: red;
}
```

```python
def greet(name):
    return f"hi {name}"
```

```rust
fn main() {
    let value = 42;
}
```

```go
package main

func main() {
    value := 42
}
```

```sql
SELECT id FROM users WHERE active = true;
```

```diff
- old
+ new
```

```dockerfile
FROM alpine:3
RUN echo hi
```

```viml
set number
let g:name = "mdv"
function! Greet(name) abort
  echo "hi " . a:name
endfunction
```

```toml
[preview]
width = "1024px"
font_size = "16px"
```

```http
GET /health HTTP/1.1
Host: 127.0.0.1:4317
Accept: application/json
```

```make
build:
	cc -o app main.c
```

```cmake
cmake_minimum_required(VERSION 3.20)
project(mdv)
add_executable(app main.c)
```

```just
build:
    cc -o app main.c
```

```hcl
resource "null_resource" "mdv" {
  triggers = {
    name = "mdv"
  }
}
```

```terraform
variable "region" {
  type    = string
  default = "eu-west-1"
}
```

```nix
{ pkgs ? import <nixpkgs> {} }:
pkgs.mkShell {
  buildInputs = [ pkgs.bun ];
}
```

```ssh-config
Host mdv
  HostName 127.0.0.1
  User felix
```

```dotenv
MDV_PORT=4317
MDV_THEME=dark
```

```regexp
^(?<name>[a-z]+)-\d+$
```

```systemd
[Unit]
Description=mdv

[Service]
ExecStart=/usr/local/bin/mdv
```

```solidity
pragma solidity ^0.8.0;

contract Box {
  uint256 public value;

  function set(uint256 next) public {
    value = next;
  }
}
```

```vyper
value: public(uint256)

@external
def set(next: uint256):
    self.value = next
```

```cairo
#[starknet::contract]
mod Box {
    #[storage]
    struct Storage {
        value: u256,
    }
}
```

```cadence
pub contract Hello {
    pub fun greet(): String {
        return "hi"
    }
}
```

```move
module 0x1::hello {
    public fun greet(): u64 {
        42
    }
}
```

```clarity
(define-public (greet)
  (ok "hi"))
```

```wasm
(module
  (func $add (param i32 i32) (result i32)
    local.get 0
    local.get 1
    i32.add))
```

```wit
package mdv:example;

interface greet {
  greet: func(name: string) -> string;
}
```

```hlsl
float4 main(float2 uv : TEXCOORD0) : SV_Target {
  return float4(uv, 0.0, 1.0);
}
```

```glsl
#version 450

layout(location = 0) in vec2 uv;

void main() {
  gl_Position = vec4(uv, 0.0, 1.0);
}
```

```julia
function greet(name)
    return "hi $name"
end
```

```r
greet <- function(name) {
  paste("hi", name)
}
```

```matlab
function result = greet(name)
  result = "hi " + name;
end
```

```stata
sysuse auto
summarize price mpg
```

```sas
data work.cars;
  set sashelp.cars;
run;
```

```fortran-fixed-form
      PROGRAM HELLO
      PRINT *, 'HI'
      END
```

```fortran-free-form
program hello
  print *, "hi"
end program hello
```
