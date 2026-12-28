import { Component } from "react";
export class F extends Component {
  add() {
    if (this.isMounted()) this.forceUpdate();
  }
  render() {
    return <p />;
  }
}
