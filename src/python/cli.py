#!/usr/bin/env python3
"""
PACU床头监护断点检测系统 - CLI入口
支持 analyze、batch、export 三个子命令
"""
import argparse
import sys
import os
import json
import csv
from pathlib import Path
from typing import Optional, Dict, Any, List

# Add parent directory to path for imports
sys.path.insert(0, str(Path(__file__).parent))

from gap_analyzer import GAPAnalyzer
from json_adapter import JSONDataAdapter


# ANSI color codes for terminal output
class Colors:
    RESET = '\033[0m'
    RED = '\033[91m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    MAGENTA = '\033[95m'
    CYAN = '\033[96m'
    WHITE = '\033[97m'
    BOLD = '\033[1m'
    DIM = '\033[2m'


def colored(text: str, color: str, bold: bool = False) -> str:
    """Wrap text with ANSI color codes"""
    if os.getenv('NO_COLOR') or os.getenv('TERM') == 'dumb':
        return text
    color_code = getattr(Colors, color.upper(), Colors.RESET)
    bold_code = Colors.BOLD if bold else ''
    return f"{bold_code}{color_code}{text}{Colors.RESET}"


def print_gap_report(report, use_color: bool = True) -> None:
    """Print a formatted gap analysis report to console"""
    if not use_color:
        Colors.RESET = ''
        for c in ['RED', 'GREEN', 'YELLOW', 'BLUE', 'MAGENTA', 'CYAN', 'WHITE', 'BOLD', 'DIM']:
            setattr(Colors, c, '')

    print()
    print(colored("=" * 60, "CYAN", bold=True))
    print(colored(f"  PACU信息瓶颈分析报告 - 患者 {report.patient_id}", "CYAN", bold=True))
    print(colored("=" * 60, "CYAN", bold=True))
    print()

    # Summary section
    print(colored("【汇总信息】", "MAGENTA", bold=True))
    summary = report.summary
    print(f"  患者ID: {colored(report.patient_id, 'YELLOW')}")
    print(f"  场景: {colored(summary.get('scenario', 'unknown'), 'YELLOW')}")
    print(f"  分析时间: {colored(summary.get('analysis_time', ''), 'YELLOW')}")
    print()

    # Gap score section
    gap_score = report.gap_score
    if gap_score < 2:
        score_color = "GREEN"
    elif gap_score < 5:
        score_color = "YELLOW"
    elif gap_score < 7:
        score_color = "MAGENTA"
    else:
        score_color = "RED"

    print(colored("【断点评分】", "MAGENTA", bold=True))
    print(f"  综合评分: {colored(f'{gap_score:.1f}', score_color, bold=True)} / 10.0")
    print(f"  严重程度: {colored(report.gap_severity_level, score_color, bold=True)}")
    print(f"  断点数量: {colored(str(summary.get('gap_count', 0)), 'YELLOW')}")
    print(f"  SPC告警数: {colored(str(summary.get('spc_alert_count', 0)), 'YELLOW')}")
    print(f"  严重告警: {colored(str(summary.get('critical_spc_alerts', 0)), 'RED' if summary.get('critical_spc_alerts', 0) > 0 else 'GREEN')}")
    print()

    # Gap points section
    if report.gap_points:
        print(colored("【断点详情】", "MAGENTA", bold=True))
        for i, gp in enumerate(report.gap_points[:10], 1):  # Show top 10
            severity = gp.get('severity', 0)
            if severity >= 7:
                sev_color = "RED"
            elif severity >= 5:
                sev_color = "MAGENTA"
            elif severity >= 3:
                sev_color = "YELLOW"
            else:
                sev_color = "GREEN"

            print(f"  {i}. [{colored(f'{severity:.1f}', sev_color, bold=True)}] "
                  f"{gp.get('vital_name_cn', gp.get('vital_name', 'unknown'))} @ "
                  f"{gp.get('timestamp', 'N/A')}")
            print(f"     {gp.get('description', '')}")
            print(f"     变化: {gp.get('value_before', 0):.1f} → {gp.get('value_after', 0):.1f}")
        if len(report.gap_points) > 10:
            print(f"  ... 还有 {len(report.gap_points) - 10} 个断点")
        print()

    # SPC alerts section
    if report.spc_alerts:
        print(colored("【SPC告警】", "MAGENTA", bold=True))
        critical_alerts = [a for a in report.spc_alerts if a.get('severity', 0) >= 4]
        warning_alerts = [a for a in report.spc_alerts if 2 <= a.get('severity', 0) <= 3]

        if critical_alerts:
            print(f"  {colored('严重告警', 'RED', bold=True)}: {len(critical_alerts)} 条")
            for a in critical_alerts[:5]:
                print(f"    - {a.get('vital_name_cn', a.get('vital_name'))}: {a.get('description', '')}")
            if len(critical_alerts) > 5:
                print(f"    ... 还有 {len(critical_alerts) - 5} 条")
        if warning_alerts:
            print(f"  {colored('警告告警', 'YELLOW', bold=True)}: {len(warning_alerts)} 条")
        print()

    # Recommendations section
    if report.recommendations:
        print(colored("【整改建议】", "MAGENTA", bold=True))
        for i, rec in enumerate(report.recommendations, 1):
            # Check recommendation type
            if '【紧急】' in rec:
                rec_color = "RED"
            elif '【重要】' in rec:
                rec_color = "MAGENTA"
            elif '【提醒】' in rec:
                rec_color = "YELLOW"
            elif '【正常】' in rec:
                rec_color = "GREEN"
            else:
                rec_color = "WHITE"
            print(f"  {i}. {colored(rec, rec_color)}")
        print()

    print(colored("=" * 60, "CYAN", bold=True))
    print()


def export_to_json(report, output_path: str) -> None:
    """Export report to JSON file"""
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(report.to_dict(), f, ensure_ascii=False, indent=2)
    print(f"Exported JSON to: {output_path}")


def export_to_csv(report, output_path: str) -> None:
    """Export report to CSV file"""
    with open(output_path, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)

        # Write header
        writer.writerow([
            'patient_id', 'scenario', 'gap_score', 'gap_severity_level',
            'gap_count', 'spc_alert_count', 'critical_spc_alerts',
            'analysis_time', 'recommendations'
        ])

        # Write data
        summary = report.summary
        writer.writerow([
            report.patient_id,
            summary.get('scenario', ''),
            report.gap_score,
            report.gap_severity_level,
            summary.get('gap_count', 0),
            summary.get('spc_alert_count', 0),
            summary.get('critical_spc_alerts', 0),
            summary.get('analysis_time', ''),
            ' | '.join(report.recommendations)
        ])
    print(f"Exported CSV to: {output_path}")


def cmd_analyze(args) -> int:
    """Execute analyze subcommand"""
    data_dir = args.data_dir or os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'data')
    analyzer = GAPAnalyzer(data_dir=data_dir, lambda_=args.lambda_, L=args.L)

    # Load or analyze
    if args.load:
        report = analyzer.load_report(args.patient)
        if report is None:
            print(f"Error: No report found for patient {args.patient}")
            return 1
    else:
        report = analyzer.analyze(args.patient)
        if report is None:
            print(f"Error: Failed to analyze patient {args.patient}")
            return 1

    # Output
    if args.output:
        if args.format == 'json':
            export_to_json(report, args.output)
        elif args.format == 'csv':
            export_to_csv(report, args.output)
        else:
            print(f"Error: Unsupported format {args.format}")
            return 1
    else:
        print_gap_report(report, use_color=not args.no_color)

    return 0


def cmd_batch(args) -> int:
    """Execute batch subcommand"""
    data_dir = args.data_dir or os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'data')
    analyzer = GAPAnalyzer(data_dir=data_dir, lambda_=args.lambda_, L=args.L)

    print(colored("开始批量分析...", "CYAN", bold=True))
    print()

    results = analyzer.analyze_batch()

    if not results:
        print("Error: No patient data found")
        return 1

    print(colored(f"成功分析 {len(results)} 个患者", "GREEN", bold=True))
    print()

    # Print summary table
    print(colored("-" * 70, "CYAN"))
    print(colored(f"{'患者ID':<12} {'场景':<10} {'评分':<8} {'级别':<8} {'断点数':<8} {'SPC告警':<10}",
                  "MAGENTA", bold=True))
    print(colored("-" * 70, "CYAN"))

    for patient_id, report in results.items():
        summary = report.summary
        gap_score = report.gap_score

        if gap_score < 2:
            score_color = "GREEN"
        elif gap_score < 5:
            score_color = "YELLOW"
        elif gap_score < 7:
            score_color = "MAGENTA"
        else:
            score_color = "RED"

        print(f"{patient_id:<12} "
              f"{summary.get('scenario', 'unknown'):<10} "
              f"{colored(f'{gap_score:.1f}', score_color):<8} "
              f"{colored(report.gap_severity_level, score_color):<8} "
              f"{summary.get('gap_count', 0):<8} "
              f"{summary.get('spc_alert_count', 0):<10}")

    print(colored("-" * 70, "CYAN"))
    print()

    # Export if requested
    if args.output:
        output_file = args.output
        if args.format == 'json':
            all_data = {pid: report.to_dict() for pid, report in results.items()}
            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(all_data, f, ensure_ascii=False, indent=2)
            print(f"Exported batch results to: {output_file}")
        elif args.format == 'csv':
            with open(output_file, 'w', encoding='utf-8', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['patient_id', 'scenario', 'gap_score', 'gap_severity_level',
                               'gap_count', 'spc_alert_count', 'critical_spc_alerts'])
                for patient_id, report in results.items():
                    summary = report.summary
                    writer.writerow([
                        patient_id,
                        summary.get('scenario', ''),
                        report.gap_score,
                        report.gap_severity_level,
                        summary.get('gap_count', 0),
                        summary.get('spc_alert_count', 0),
                        summary.get('critical_spc_alerts', 0)
                    ])
            print(f"Exported batch results to: {output_file}")

    return 0


def cmd_export(args) -> int:
    """Execute export subcommand"""
    data_dir = args.data_dir or os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'data')
    adapter = JSONDataAdapter(data_dir)

    patient_ids = adapter.list_patients()

    if not patient_ids:
        print("Error: No patient data found")
        return 1

    print(f"Found {len(patient_ids)} patients: {', '.join(patient_ids)}")
    print()

    # Export each patient's analysis
    exported_count = 0
    for patient_id in patient_ids:
        report_data = adapter.load_analysis_result(patient_id)
        if report_data is None:
            # Run analysis if no report exists
            analyzer = GAPAnalyzer(data_dir=data_dir)
            report = analyzer.analyze(patient_id)
            if report:
                report_data = report.to_dict()
            else:
                continue

        output_path = args.output.format(patient_id=patient_id)

        # Ensure output directory exists
        os.makedirs(os.path.dirname(output_path) if os.path.dirname(output_path) else '.', exist_ok=True)

        if args.format == 'json':
            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(report_data, f, ensure_ascii=False, indent=2)
        elif args.format == 'csv':
            # Flatten for CSV
            with open(output_path, 'w', encoding='utf-8', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['patient_id', 'scenario', 'gap_score', 'gap_severity_level',
                               'gap_count', 'spc_alert_count', 'analysis_time'])
                summary = report_data.get('summary', {})
                writer.writerow([
                    report_data.get('patient_id', ''),
                    summary.get('scenario', ''),
                    report_data.get('gap_score', 0),
                    report_data.get('gap_severity_level', ''),
                    summary.get('gap_count', 0),
                    summary.get('spc_alert_count', 0),
                    summary.get('analysis_time', '')
                ])

        print(f"Exported: {output_path}")
        exported_count += 1

    print()
    print(colored(f"Exported {exported_count} reports to {args.output}", "GREEN", bold=True))

    return 0


def main():
    """Main CLI entry point"""
    parser = argparse.ArgumentParser(
        description='PACU床头监护断点检测与信息瓶颈量化系统',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  %(prog)s analyze P001                    分析单个患者
  %(prog)s analyze P001 --format json     分析并输出JSON
  %(prog)s analyze P001 -o report.json    分析并保存到文件
  %(prog)s batch                           批量分析所有患者
  %(prog)s export --format csv -o out/{patient_id}.csv  导出所有报告
        """
    )

    # Global arguments
    parser.add_argument('--data-dir', '-d', help='数据目录路径')
    parser.add_argument('--lambda', '-l', type=float, default=0.3, dest='lambda_',
                       help='EWMA平滑参数 (default: 0.3)')
    parser.add_argument('--L', type=float, default=3.0, help='控制限系数 (default: 3.0)')
    parser.add_argument('--no-color', action='store_true', help='禁用彩色输出')

    # Subcommands
    subparsers = parser.add_subparsers(dest='command', help='子命令')

    # Analyze subcommand
    analyze_parser = subparsers.add_parser('analyze', help='分析单个患者')
    analyze_parser.add_argument('patient', help='患者ID')
    analyze_parser.add_argument('--load', action='store_true',
                                help='从已有报告加载（不重新分析）')
    analyze_parser.add_argument('--output', '-o', help='输出文件路径')
    analyze_parser.add_argument('--format', '-f', choices=['json', 'csv'], default='json',
                               help='输出格式 (default: json)')

    # Batch subcommand
    batch_parser = subparsers.add_parser('batch', help='批量分析所有患者')
    batch_parser.add_argument('--output', '-o', help='批量输出文件路径')
    batch_parser.add_argument('--format', '-f', choices=['json', 'csv'], default='json',
                             help='输出格式 (default: json)')

    # Export subcommand
    export_parser = subparsers.add_parser('export', help='导出已有分析结果')
    export_parser.add_argument('--output', '-o', required=True,
                              help='输出文件路径，支持 {patient_id} 占位符')
    export_parser.add_argument('--format', '-f', choices=['json', 'csv'], default='csv',
                             help='输出格式 (default: csv)')

    args = parser.parse_args()

    if args.command is None:
        parser.print_help()
        return 1

    if args.command == 'analyze':
        return cmd_analyze(args)
    elif args.command == 'batch':
        return cmd_batch(args)
    elif args.command == 'export':
        return cmd_export(args)
    else:
        parser.print_help()
        return 1


if __name__ == '__main__':
    sys.exit(main())