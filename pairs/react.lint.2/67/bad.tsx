import { Component } from "react";
import { findDOMNode } from "react-dom";
export class F extends Component {
  componentDidMount() {
    findDOMNode(this);
  }
  render() {
    return <p />;
  }
}
