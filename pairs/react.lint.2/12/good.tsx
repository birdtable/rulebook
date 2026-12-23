import { Component, createRef } from "react";
export class F extends Component {
  ref = createRef<HTMLParagraphElement>();
  render() {
    return <p ref={this.ref} />;
  }
}
