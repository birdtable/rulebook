import { Component } from "react";
export class F extends Component {
  add() {
    this.forceUpdate();
  }
  render() {
    return <p />;
  }
}
